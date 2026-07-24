import { useEffect, useMemo, useRef, useState } from 'react';
import * as tf from '@tensorflow/tfjs';
import { Holistic, type Results } from '@mediapipe/holistic';
import socketManager from '@/utils/socketManager';

const MODEL_URL = '/asl/model/model.json';
const LABELS_URL = '/asl/model/labels.txt';
const MP_HOLISTIC_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/holistic@0.5.1675471629';
const MP_HOLISTIC_LOCAL = '/mediapipe/holistic';
const MP_HOLISTIC_BASES = [MP_HOLISTIC_LOCAL, MP_HOLISTIC_CDN] as const;
const MAX_HOLISTIC_RETRIES = 4;
const SEQ_LEN = 30;
const FEATURE_SIZE = 159;
const CONFIDENCE_THRESHOLD = 0.85;
const MOTION_THRESHOLD = 0.005;
const IDLE_INDEX = 40;
const PREDICTION_BUFFER_SIZE = 5;
const MIN_STABLE_PREDICTIONS = 3;
const EMIT_COOLDOWN_MS = 1200;
const POSE_INDICES = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26] as const;
const MOVE_INDICES = [0, 21, 45, 46] as const;

type HolisticInstance = {
    setOptions: (options: Record<string, unknown>) => void;
    onResults: (cb: (results: Results) => void) => void;
    send: (input: { image: HTMLCanvasElement | HTMLVideoElement }) => Promise<void>;
    close: () => Promise<void>;
};

type HolisticCtor = new (config: { locateFile: (file: string) => string }) => HolisticInstance;

function resolveHolisticAsset(base: string, file: string): string {
    // Prefer non-SIMD wasm to avoid browser/runtime-specific SIMD init failures.
    let resolvedFile = file;
    if (resolvedFile.includes('holistic_solution_simd_wasm_bin')) {
        resolvedFile = resolvedFile.replace('holistic_solution_simd_wasm_bin', 'holistic_solution_wasm_bin');
    }
    return `${base}/${resolvedFile}`;
}

interface SignRecognitionProps {
    roomCode: string;
    onPrediction?: (text: string) => void;
    fallbackStream?: MediaStream | null;
}

interface DebugInfo {
    handsDetected: boolean;
    motionDetected: boolean;
    confidence: number;
    predictedIndex: number;
    emittedAt: string;
}

class ZeroPadding1D extends tf.layers.Layer {
    private leftPad: number;
    private rightPad: number;

    constructor(config: tf.serialization.ConfigDict = {}) {
        super(config);
        const rawPadding = (config as { padding?: number | [number, number] }).padding ?? [1, 1];
        if (Array.isArray(rawPadding)) {
            this.leftPad = Number(rawPadding[0] ?? 0);
            this.rightPad = Number(rawPadding[1] ?? 0);
        } else {
            const pad = Number(rawPadding || 0);
            this.leftPad = pad;
            this.rightPad = pad;
        }
    }

    call(inputs: tf.Tensor | tf.Tensor[]): tf.Tensor {
        const x = Array.isArray(inputs) ? inputs[0] : inputs;
        return tf.pad(x, [
            [0, 0],
            [this.leftPad, this.rightPad],
            [0, 0],
        ]);
    }

    computeOutputShape(inputShape: tf.Shape | tf.Shape[]): tf.Shape | tf.Shape[] {
        if (!Array.isArray(inputShape) || inputShape.length !== 3 || Array.isArray(inputShape[0])) {
            return inputShape;
        }

        const shape = inputShape as Array<number | null>;
        const batch = shape[0];
        const steps = shape[1] == null ? null : shape[1] + this.leftPad + this.rightPad;
        const channels = shape[2];
        return [batch, steps, channels];
    }

    getConfig(): tf.serialization.ConfigDict {
        return {
            ...super.getConfig(),
            padding: [this.leftPad, this.rightPad],
        };
    }

    static get className() {
        return 'ZeroPadding1D';
    }
}

tf.serialization.registerClass(ZeroPadding1D);

function concatArrayBuffers(buffers: ArrayBuffer[]): ArrayBuffer {
    let totalLength = 0;
    for (const buffer of buffers) {
        totalLength += buffer.byteLength;
    }

    const merged = new Uint8Array(totalLength);
    let offset = 0;
    for (const buffer of buffers) {
        merged.set(new Uint8Array(buffer), offset);
        offset += buffer.byteLength;
    }

    return merged.buffer;
}

function deepCloneJson<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function patchLegacyModelConfig(modelJson: any, convPaddingMode: 'causal_emulated' | 'same'): any {
    const layers = modelJson?.modelTopology?.model_config?.config?.layers;
    if (!Array.isArray(layers)) {
        return modelJson;
    }

    const patchedLayers: any[] = [];

    for (const layer of layers) {
        const cfg = layer?.config;
        if (!cfg) {
            patchedLayers.push(layer);
            continue;
        }

        if (layer.class_name === 'Conv1D') {
            if (Array.isArray(cfg.kernel_size) && cfg.kernel_size.length === 1) {
                cfg.kernel_size = cfg.kernel_size[0];
            }
            if (Array.isArray(cfg.strides) && cfg.strides.length === 1) {
                cfg.strides = cfg.strides[0];
            }
            if (Array.isArray(cfg.dilation_rate) && cfg.dilation_rate.length === 1) {
                cfg.dilation_rate = cfg.dilation_rate[0];
            }

            const isCausal = cfg.padding === 'causal';
            if (convPaddingMode === 'causal_emulated' && isCausal) {
                const kernel = Number(cfg.kernel_size || 1);
                const dilation = Number(cfg.dilation_rate || 1);
                const leftPad = Math.max(0, (kernel - 1) * dilation);
                const padName = `${cfg.name}_causal_pad`;

                const padLayer = {
                    class_name: 'ZeroPadding1D',
                    config: {
                        name: padName,
                        trainable: true,
                        dtype: cfg.dtype || 'float32',
                        padding: [leftPad, 0],
                    },
                    name: padName,
                    inbound_nodes: layer.inbound_nodes,
                };

                cfg.padding = 'valid';
                layer.inbound_nodes = [[[padName, 0, 0, {}]]];
                patchedLayers.push(padLayer);
            } else if (convPaddingMode === 'same') {
                cfg.padding = 'same';
            }

            if (cfg.data_format === 'channels_last') {
                cfg.data_format = 'channelsLast';
            }
        }

        if (layer.class_name === 'BatchNormalization' && Array.isArray(cfg.axis) && cfg.axis.length === 1) {
            cfg.axis = cfg.axis[0];
        }

        if (layer.class_name === 'SpatialDropout1D') {
            delete cfg.noise_shape;
        }

        if (layer.class_name === 'TimeDistributed' && cfg.layer?.class_name === 'BatchNormalization') {
            const innerCfg = cfg.layer.config;
            if (innerCfg && Array.isArray(innerCfg.axis) && innerCfg.axis.length === 1) {
                innerCfg.axis = innerCfg.axis[0];
            }
        }

        patchedLayers.push(layer);
    }

    modelJson.modelTopology.model_config.config.layers = patchedLayers;
    return modelJson;
}

async function loadPatchedModelFromJson(modelJson: any, modelUrl: string): Promise<tf.LayersModel> {
    const manifest = modelJson.weightsManifest;
    if (!Array.isArray(manifest) || manifest.length === 0) {
        throw new Error('Invalid model weights manifest.');
    }

    const modelBase = new URL(modelUrl, window.location.href);
    const allSpecs: any[] = [];
    const shardBuffers: ArrayBuffer[] = [];

    for (const group of manifest) {
        if (Array.isArray(group.weights)) {
            allSpecs.push(...group.weights);
        }

        const paths = Array.isArray(group.paths) ? group.paths : [];
        for (const shardPath of paths) {
            const weightUrl = new URL(shardPath, modelBase).toString();
            const weightRes = await fetch(weightUrl);
            if (!weightRes.ok) {
                throw new Error(`Failed to load weight shard: ${shardPath}`);
            }
            shardBuffers.push(await weightRes.arrayBuffer());
        }
    }

    const weightData = concatArrayBuffers(shardBuffers);
    const handler = tf.io.fromMemory({
        modelTopology: modelJson.modelTopology,
        weightSpecs: allSpecs,
        weightData,
    });

    return tf.loadLayersModel(handler);
}

async function loadPatchedModel(modelUrl: string): Promise<{ model: tf.LayersModel; mode: string }> {
    const modelResponse = await fetch(modelUrl);
    if (!modelResponse.ok) {
        throw new Error(`Failed to load model manifest from ${modelUrl}`);
    }

    const originalModelJson = await modelResponse.json();
    const paddingsToTry: Array<'causal_emulated' | 'same'> = ['causal_emulated', 'same'];
    let lastError: unknown = null;

    for (const mode of paddingsToTry) {
        try {
            const modelJson = patchLegacyModelConfig(deepCloneJson(originalModelJson), mode);
            const model = await loadPatchedModelFromJson(modelJson, modelUrl);

            const probe = tf.zeros([1, SEQ_LEN, FEATURE_SIZE], 'float32');
            const out = model.predict(probe) as tf.Tensor;
            await out.data();
            probe.dispose();
            out.dispose();

            return { model, mode };
        } catch (error) {
            lastError = error;
            console.warn(`Model load failed with conv padding '${mode}':`, error);
        }
    }

    throw lastError instanceof Error ? lastError : new Error('Unable to load model with patched configs.');
}

function pushWithMax<T>(arr: T[], value: T, maxLen: number) {
    arr.push(value);
    if (arr.length > maxLen) {
        arr.shift();
    }
}

function getMode(values: number[]): number {
    const counts = new Map<number, number>();
    let bestVal = values[0];
    let bestCount = 0;

    for (const value of values) {
        const nextCount = (counts.get(value) || 0) + 1;
        counts.set(value, nextCount);
        if (nextCount > bestCount) {
            bestCount = nextCount;
            bestVal = value;
        }
    }

    return bestVal;
}

function detectMotion(currentRaw: Float32Array | null, previousRaw: Float32Array | null): boolean {
    if (!currentRaw || !previousRaw) {
        return true;
    }

    let sumSq = 0;
    for (const idx of MOVE_INDICES) {
        const base = idx * 3;
        const dx = currentRaw[base] - previousRaw[base];
        const dy = currentRaw[base + 1] - previousRaw[base + 1];
        const dz = currentRaw[base + 2] - previousRaw[base + 2];
        sumSq += dx * dx + dy * dy + dz * dz;
    }

    return Math.sqrt(sumSq) > MOTION_THRESHOLD;
}

function normalizeHand(hand: number[][]): number[][] {
    const hasPoints = hand.some(([x, y, z]) => x !== 0 || y !== 0 || z !== 0);
    if (!hasPoints) {
        return hand.map(([x, y, z]) => [x, y, z]);
    }

    const [wx, wy, wz] = hand[0];
    const shifted = hand.map(([x, y, z]) => [x - wx, y - wy, z - wz]);

    let maxDist = 0;
    for (const [x, y, z] of shifted) {
        const d = Math.hypot(x, y, z);
        if (d > maxDist) {
            maxDist = d;
        }
    }

    if (maxDist > 0) {
        for (const point of shifted) {
            point[0] /= maxDist;
            point[1] /= maxDist;
            point[2] /= maxDist;
        }
    }

    return shifted;
}

function normalizeHolistic(frameLandmarks: Float32Array): Float32Array {
    const frame = Array.from(frameLandmarks);

    const leftHand: number[][] = [];
    const rightHand: number[][] = [];
    const pose: number[][] = [];

    for (let i = 0; i < 21; i += 1) {
        const b = i * 3;
        leftHand.push([frame[b], frame[b + 1], frame[b + 2]]);
    }

    for (let i = 0; i < 21; i += 1) {
        const b = 63 + i * 3;
        rightHand.push([frame[b], frame[b + 1], frame[b + 2]]);
    }

    for (let i = 0; i < 11; i += 1) {
        const b = 126 + i * 3;
        pose.push([frame[b], frame[b + 1], frame[b + 2]]);
    }

    const center = [
        (pose[1][0] + pose[2][0]) / 2,
        (pose[1][1] + pose[2][1]) / 2,
        (pose[1][2] + pose[2][2]) / 2,
    ];

    const shoulderWidth = Math.hypot(
        pose[1][0] - pose[2][0],
        pose[1][1] - pose[2][1],
        pose[1][2] - pose[2][2],
    );
    const scaleFactor = shoulderWidth > 0.01 ? 1 / shoulderWidth : 1;

    const normalized = new Float32Array(FEATURE_SIZE);
    const nLeftHand = normalizeHand(leftHand);
    const nRightHand = normalizeHand(rightHand);

    for (let i = 0; i < 21; i += 1) {
        const b = i * 3;
        normalized[b] = nLeftHand[i][0];
        normalized[b + 1] = nLeftHand[i][1];
        normalized[b + 2] = nLeftHand[i][2];
    }

    for (let i = 0; i < 21; i += 1) {
        const b = 63 + i * 3;
        normalized[b] = nRightHand[i][0];
        normalized[b + 1] = nRightHand[i][1];
        normalized[b + 2] = nRightHand[i][2];
    }

    const leftHandActive = leftHand.some(([x, y, z]) => x !== 0 || y !== 0 || z !== 0);
    const rightHandActive = rightHand.some(([x, y, z]) => x !== 0 || y !== 0 || z !== 0);

    if (leftHandActive) {
        normalized[126] = (leftHand[0][0] - center[0]) * scaleFactor;
        normalized[127] = (leftHand[0][1] - center[1]) * scaleFactor;
        normalized[128] = (leftHand[0][2] - center[2]) * scaleFactor;
    }

    if (rightHandActive) {
        normalized[129] = (rightHand[0][0] - center[0]) * scaleFactor;
        normalized[130] = (rightHand[0][1] - center[1]) * scaleFactor;
        normalized[131] = (rightHand[0][2] - center[2]) * scaleFactor;
    }

    normalized[132] = (pose[0][0] - center[0]) * scaleFactor;
    normalized[133] = (pose[0][1] - center[1]) * scaleFactor;
    normalized[134] = (pose[0][2] - center[2]) * scaleFactor;

    normalized[135] = (pose[3][0] - center[0]) * scaleFactor;
    normalized[136] = (pose[3][1] - center[1]) * scaleFactor;
    normalized[137] = (pose[3][2] - center[2]) * scaleFactor;

    normalized[138] = (pose[4][0] - center[0]) * scaleFactor;
    normalized[139] = (pose[4][1] - center[1]) * scaleFactor;
    normalized[140] = (pose[4][2] - center[2]) * scaleFactor;

    return normalized;
}

function extractHolistic159(results: Results): Float32Array | null {
    const pose = results.poseLandmarks;
    if (!pose) {
        return null;
    }

    const out = new Float32Array(FEATURE_SIZE);
    let cursor = 0;

    for (let i = 0; i < 21; i += 1) {
        const lm = results.leftHandLandmarks?.[i];
        if (lm) {
            out[cursor] = lm.x;
            out[cursor + 1] = lm.y;
            out[cursor + 2] = lm.z;
        }
        cursor += 3;
    }

    for (let i = 0; i < 21; i += 1) {
        const lm = results.rightHandLandmarks?.[i];
        if (lm) {
            out[cursor] = lm.x;
            out[cursor + 1] = lm.y;
            out[cursor + 2] = lm.z;
        }
        cursor += 3;
    }

    for (const poseIndex of POSE_INDICES) {
        const lm = pose[poseIndex];
        out[cursor] = lm?.x ?? 0;
        out[cursor + 1] = lm?.y ?? 0;
        out[cursor + 2] = lm?.z ?? 0;
        cursor += 3;
    }

    return out;
}

export default function SignRecognition({ roomCode, onPrediction, fallbackStream }: SignRecognitionProps) {
    const [status, setStatus] = useState('Initializing sign recognition...');
    const [latestPrediction, setLatestPrediction] = useState('...');
    const [debugInfo, setDebugInfo] = useState<DebugInfo>({
        handsDetected: false,
        motionDetected: false,
        confidence: 0,
        predictedIndex: -1,
        emittedAt: '--:--:--',
    });

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const modelRef = useRef<tf.LayersModel | null>(null);
    const labelsRef = useRef<string[]>([]);
    const holisticRef = useRef<HolisticInstance | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const ownsStreamRef = useRef(false);
    const sequenceRef = useRef<Float32Array[]>([]);
    const predictionBufferRef = useRef<number[]>([]);
    const isInferencingRef = useRef(false);
    const animationFrameRef = useRef<number | null>(null);
    const mountedRef = useRef(false);
    const lastEmitRef = useRef<{ text: string; ts: number } | null>(null);
    const previousRawRef = useRef<Float32Array | null>(null);
    const lastConfidenceRef = useRef(0);
    const lastPredIndexRef = useRef(-1);
    const debugUpdateAtRef = useRef(0);
    const holisticRetryRef = useRef(0);
    const holisticBaseIndexRef = useRef(0);
    const initSessionRef = useRef(0);
    const reinitializingHolisticRef = useRef(false);
    const stopProcessingRef = useRef(false);
    const holisticBusyRef = useRef(false);

    const mirrorCanvas = useMemo(() => document.createElement('canvas'), []);
    const inferenceCanvas = useMemo(() => document.createElement('canvas'), []);

    const getMirroredInputFrame = () => {
        const video = videoRef.current;
        if (!video) {
            return null;
        }

        const width = video.videoWidth;
        const height = video.videoHeight;
        if (!width || !height) {
            return video;
        }

        if (inferenceCanvas.width !== width || inferenceCanvas.height !== height) {
            inferenceCanvas.width = width;
            inferenceCanvas.height = height;
        }

        const ctx = inferenceCanvas.getContext('2d');
        if (!ctx) {
            return video;
        }

        ctx.save();
        ctx.clearRect(0, 0, width, height);
        ctx.translate(width, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, width, height);
        ctx.restore();

        return inferenceCanvas;
    };

    useEffect(() => {
        mountedRef.current = true;
        initSessionRef.current += 1;
        const sessionId = initSessionRef.current;

        const isActive = () => mountedRef.current && initSessionRef.current === sessionId;

        const safeCloseHolistic = async () => {
            if (!holisticRef.current) {
                return;
            }

            const toClose = holisticRef.current;
            holisticRef.current = null;
            try {
                await toClose.close();
            } catch {
                // Ignore cleanup close errors.
            }
        };

        const resetHolistic = async () => {
            if (!isActive()) {
                return;
            }

            reinitializingHolisticRef.current = true;
            await safeCloseHolistic();

            const base = MP_HOLISTIC_BASES[holisticBaseIndexRef.current] || MP_HOLISTIC_CDN;
            const HolisticCtorRef = Holistic as unknown as HolisticCtor;

            const holistic = new HolisticCtorRef({
                locateFile: (file) => resolveHolisticAsset(base, file),
            });

            holistic.setOptions({
                modelComplexity: 1,
                smoothLandmarks: true,
                enableSegmentation: false,
                smoothSegmentation: false,
                refineFaceLandmarks: false,
                minDetectionConfidence: 0.5,
                minTrackingConfidence: 0.5,
            });

            holistic.onResults((results) => {
                void handleResults(results);
            });

            if (!isActive()) {
                try {
                    await holistic.close();
                } catch {
                    // Ignore cleanup close errors.
                }
                reinitializingHolisticRef.current = false;
                return;
            }

            holisticRef.current = holistic;
            reinitializingHolisticRef.current = false;
        };

        const start = async () => {
            try {
                if (!navigator.mediaDevices?.getUserMedia) {
                    throw new Error('getUserMedia is not supported in this browser.');
                }

                stopProcessingRef.current = false;
                holisticRetryRef.current = 0;

                setStatus('Loading TensorFlow.js model...');
                const { model, mode } = await loadPatchedModel(MODEL_URL);
                if (!isActive()) {
                    model.dispose();
                    return;
                }
                modelRef.current = model;
                setStatus(`Model loaded (${mode})`);

                setStatus('Loading labels...');
                const labelsResponse = await fetch(LABELS_URL);
                if (!labelsResponse.ok) {
                    throw new Error('Failed to load labels file.');
                }
                const labelsText = await labelsResponse.text();
                if (!isActive()) {
                    return;
                }
                labelsRef.current = labelsText
                    .split(/\r?\n/)
                    .map((item) => item.trim())
                    .filter(Boolean);

                setStatus('Starting camera...');
                let stream: MediaStream | null = null;
                let ownsStream = false;

                try {
                    stream = await navigator.mediaDevices.getUserMedia({
                        video: {
                            width: { ideal: 1280 },
                            height: { ideal: 720 },
                            facingMode: 'user',
                        },
                        audio: false,
                    });
                    ownsStream = true;
                } catch (cameraError) {
                    const fallbackTrack = fallbackStream?.getVideoTracks()?.[0];
                    if (fallbackTrack && fallbackTrack.readyState === 'live') {
                        stream = new MediaStream([fallbackTrack]);
                        ownsStream = false;
                        setStatus('Using meeting camera stream for sign mode');
                    } else {
                        throw cameraError;
                    }
                }

                if (!stream || stream.getVideoTracks().length === 0) {
                    throw new Error('No usable video track found for sign recognition.');
                }

                if (!isActive()) {
                    stream.getTracks().forEach((track) => track.stop());
                    return;
                }
                streamRef.current = stream;
                ownsStreamRef.current = ownsStream;

                const video = videoRef.current;
                if (!video) {
                    throw new Error('Video element is not available.');
                }
                video.srcObject = stream;
                await video.play();
                if (!isActive()) {
                    return;
                }

                setStatus('Initializing MediaPipe Holistic...');
                await resetHolistic();
                if (!isActive()) {
                    return;
                }

                setStatus('Sign mode active');
                processFrame();
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Failed to initialize sign recognition.';
                setStatus(message);
            }
        };

        const processFrame = () => {
            if (!isActive()) {
                return;
            }

            if (stopProcessingRef.current) {
                return;
            }

            const video = videoRef.current;
            const holistic = holisticRef.current;
            if (!video || !holistic) {
                animationFrameRef.current = requestAnimationFrame(processFrame);
                return;
            }

            const inputImage = getMirroredInputFrame() ?? video;

            if (holisticBusyRef.current) {
                animationFrameRef.current = requestAnimationFrame(processFrame);
                return;
            }

            holisticBusyRef.current = true;

            void holistic.send({ image: inputImage }).catch((err: Error) => {
                if (!mountedRef.current) {
                    return;
                }

                const message = err?.message || 'unknown error';
                if (/aborted|module\.arguments|argument|memory access out of bounds|out of bounds|runtimeerror/i.test(message)) {
                    if (holisticRetryRef.current < MAX_HOLISTIC_RETRIES) {
                        holisticRetryRef.current += 1;
                        holisticBaseIndexRef.current = (holisticBaseIndexRef.current + 1) % MP_HOLISTIC_BASES.length;
                        if (!reinitializingHolisticRef.current) {
                            const nextBase = MP_HOLISTIC_BASES[holisticBaseIndexRef.current];
                            const baseLabel = nextBase === MP_HOLISTIC_LOCAL ? 'local assets' : 'CDN assets';
                            setStatus(
                                `Holistic runtime mismatch, reinitializing (${holisticRetryRef.current}/${MAX_HOLISTIC_RETRIES}) with ${baseLabel}...`
                            );
                            void resetHolistic();
                        }
                    } else {
                        stopProcessingRef.current = true;
                        void safeCloseHolistic();
                        setStatus('Holistic failed after retries. Try disabling browser extensions and reload.');
                    }
                    return;
                }

                setStatus(`Holistic error: ${message}`);
            }).finally(() => {
                holisticBusyRef.current = false;
            });

            animationFrameRef.current = requestAnimationFrame(processFrame);
        };

        const handleResults = async (results: Results) => {
            const frameLandmarks = extractHolistic159(results);
            if (!frameLandmarks) {
                return;
            }

            const hasHands = Boolean(results.leftHandLandmarks || results.rightHandLandmarks);
            const motionDetected = detectMotion(frameLandmarks, previousRawRef.current);
            previousRawRef.current = new Float32Array(frameLandmarks);

            const nowPerf = performance.now();
            if (nowPerf - debugUpdateAtRef.current > 200) {
                debugUpdateAtRef.current = nowPerf;
                setDebugInfo((prev) => ({
                    ...prev,
                    handsDetected: hasHands,
                    motionDetected,
                    confidence: lastConfidenceRef.current,
                    predictedIndex: lastPredIndexRef.current,
                }));
            }

            const normalized = normalizeHolistic(frameLandmarks);
            pushWithMax(sequenceRef.current, normalized, SEQ_LEN);

            drawPreview(results);

            if (sequenceRef.current.length < SEQ_LEN || isInferencingRef.current || !modelRef.current) {
                return;
            }

            isInferencingRef.current = true;
            try {
                if (!(hasHands || motionDetected)) {
                    setLatestPrediction('STILL');
                    lastConfidenceRef.current = 0;
                    return;
                }

                const inputArray = new Float32Array(SEQ_LEN * FEATURE_SIZE);
                for (let i = 0; i < SEQ_LEN; i += 1) {
                    inputArray.set(sequenceRef.current[i], i * FEATURE_SIZE);
                }

                const probs = tf.tidy(() => {
                    const x = tf.tensor(inputArray, [1, SEQ_LEN, FEATURE_SIZE], 'float32');
                    const y = modelRef.current!.predict(x) as tf.Tensor;
                    return Float32Array.from(y.dataSync());
                });

                let maxIndex = 0;
                let maxConf = probs[0] ?? 0;
                for (let i = 1; i < probs.length; i += 1) {
                    if (probs[i] > maxConf) {
                        maxConf = probs[i];
                        maxIndex = i;
                    }
                }

                lastConfidenceRef.current = maxConf;
                lastPredIndexRef.current = maxIndex;

                if (labelsRef.current.length > IDLE_INDEX && maxIndex === IDLE_INDEX) {
                    setLatestPrediction('---');
                    return;
                }

                if (maxConf < CONFIDENCE_THRESHOLD) {
                    setLatestPrediction('LISTENING...');
                    return;
                }

                pushWithMax(predictionBufferRef.current, maxIndex, PREDICTION_BUFFER_SIZE);
                if (predictionBufferRef.current.length < MIN_STABLE_PREDICTIONS) {
                    return;
                }

                const stableIndex = getMode(predictionBufferRef.current);
                const stableText = labelsRef.current[stableIndex] || `Class_${stableIndex}`;
                const normalizedText = stableText.trim();
                if (!normalizedText) {
                    return;
                }

                setLatestPrediction(`${normalizedText} (${(maxConf * 100).toFixed(1)}%)`);

                const now = Date.now();
                const lastEmit = lastEmitRef.current;
                const shouldEmit =
                    !lastEmit ||
                    lastEmit.text !== normalizedText ||
                    now - lastEmit.ts >= EMIT_COOLDOWN_MS;

                if (shouldEmit) {
                    socketManager.sendSignText(roomCode, normalizedText);
                    onPrediction?.(normalizedText);
                    lastEmitRef.current = { text: normalizedText, ts: now };

                    setDebugInfo((prev) => ({
                        ...prev,
                        emittedAt: new Date(now).toLocaleTimeString(),
                    }));
                }
            } catch (error) {
                const message = error instanceof Error ? error.message : 'Inference failed.';
                setStatus(`Inference error: ${message}`);
            } finally {
                isInferencingRef.current = false;
            }
        };

        const drawPreview = (results: Results) => {
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (!video || !canvas) {
                return;
            }

            const width = video.videoWidth;
            const height = video.videoHeight;
            if (!width || !height) {
                return;
            }

            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
            }

            if (mirrorCanvas.width !== width || mirrorCanvas.height !== height) {
                mirrorCanvas.width = width;
                mirrorCanvas.height = height;
            }

            const mirrorCtx = mirrorCanvas.getContext('2d');
            const ctx = canvas.getContext('2d');
            if (!mirrorCtx || !ctx) {
                return;
            }

            mirrorCtx.save();
            mirrorCtx.clearRect(0, 0, width, height);
            mirrorCtx.translate(width, 0);
            mirrorCtx.scale(-1, 1);
            mirrorCtx.drawImage(video, 0, 0, width, height);
            mirrorCtx.restore();

            ctx.clearRect(0, 0, width, height);
            ctx.drawImage(mirrorCanvas, 0, 0, width, height);

            const drawPoints = (landmarks: Results['leftHandLandmarks'] | undefined, color: string) => {
                if (!landmarks) {
                    return;
                }
                ctx.fillStyle = color;
                for (const lm of landmarks) {
                    const x = (1 - lm.x) * width;
                    const y = lm.y * height;
                    ctx.beginPath();
                    ctx.arc(x, y, 3, 0, Math.PI * 2);
                    ctx.fill();
                }
            };

            drawPoints(results.leftHandLandmarks, '#00e27d');
            drawPoints(results.rightHandLandmarks, '#ffd54f');
        };

        void start();

        return () => {
            mountedRef.current = false;

            if (animationFrameRef.current !== null) {
                cancelAnimationFrame(animationFrameRef.current);
            }

            if (streamRef.current && ownsStreamRef.current) {
                streamRef.current.getTracks().forEach((track) => track.stop());
                streamRef.current = null;
            }
            ownsStreamRef.current = false;

            if (holisticRef.current) {
                holisticRef.current.close();
                holisticRef.current = null;
            }

            sequenceRef.current = [];
            predictionBufferRef.current = [];
            previousRawRef.current = null;
            lastConfidenceRef.current = 0;
            lastPredIndexRef.current = -1;
            stopProcessingRef.current = true;
            if (modelRef.current) {
                modelRef.current.dispose();
                modelRef.current = null;
            }
        };
    }, [fallbackStream, inferenceCanvas, mirrorCanvas, onPrediction, roomCode]);

    return (
        <div className="h-full bg-black rounded-2xl overflow-hidden relative border border-[#2a356d] shadow-lg shadow-black/50 animate-fade-in-up">
            <video ref={videoRef} autoPlay playsInline muted className="hidden" />
            <canvas ref={canvasRef} className="w-full h-full object-cover" />

            <div className="absolute top-2 right-2 flex items-center gap-1.5 bg-black/60 px-2 py-1 rounded text-[10px] text-green-400 font-bold backdrop-blur-md">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                SIGN MODE
            </div>

            <div className="absolute left-2 bottom-2 right-2 bg-black/70 rounded-lg px-3 py-2 backdrop-blur-sm border border-white/10">
                <div className="text-[10px] uppercase tracking-wide text-slate-300">Status</div>
                <div className="text-xs text-white font-medium truncate">{status}</div>
                <div className="text-[10px] uppercase tracking-wide text-slate-300 mt-1">Prediction</div>
                <div className="text-xs text-emerald-300 font-semibold truncate">{latestPrediction}</div>
            </div>

            <div className="absolute left-2 top-2 bg-black/65 rounded-md px-2 py-1.5 border border-white/10 text-[10px] font-mono text-slate-200 leading-4">
                <div>hands: {debugInfo.handsDetected ? 'yes' : 'no'}</div>
                <div>motion: {debugInfo.motionDetected ? 'yes' : 'no'}</div>
                <div>conf: {(debugInfo.confidence * 100).toFixed(1)}%</div>
                <div>idx: {debugInfo.predictedIndex >= 0 ? debugInfo.predictedIndex : '--'}</div>
                <div>emit: {debugInfo.emittedAt}</div>
            </div>
        </div>
    );
}
