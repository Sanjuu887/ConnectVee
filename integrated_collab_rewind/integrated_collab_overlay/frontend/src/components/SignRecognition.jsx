import { useEffect, useMemo, useRef, useState } from "react";
import * as tf from "@tensorflow/tfjs";


const MODEL_URL = "/api/asl/model/model.json";
const LABELS_URL = "/api/asl/model/labels.txt";
const MP_HOLISTIC_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/holistic@0.5.1675471629";
const MP_HOLISTIC_LOCAL = "/mediapipe/holistic";
const MP_HOLISTIC_BASES = [MP_HOLISTIC_LOCAL, MP_HOLISTIC_CDN];
const MAX_HOLISTIC_RETRIES = 4;
const SEQ_LEN = 30;
const FEATURE_SIZE = 159;
const CONFIDENCE_THRESHOLD = 0.85;
const MOTION_THRESHOLD = 0.005;
const IDLE_INDEX = 40;
const PREDICTION_BUFFER_SIZE = 5;
const MIN_STABLE_PREDICTIONS = 3;
const EMIT_COOLDOWN_MS = 1200;
const POSE_INDICES = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26];
const MOVE_INDICES = [0, 21, 45, 46];

function resolveHolisticAsset(base, file) {
  let resolvedFile = file;
  if (resolvedFile.includes("holistic_solution_simd_wasm_bin")) {
    resolvedFile = resolvedFile.replace(
      "holistic_solution_simd_wasm_bin",
      "holistic_solution_wasm_bin"
    );
  }
  return `${base}/${resolvedFile}`;
}

class ZeroPadding1D extends tf.layers.Layer {
  constructor(config = {}) {
    super(config);
    const rawPadding = config.padding ?? [1, 1];
    if (Array.isArray(rawPadding)) {
      this.leftPad = Number(rawPadding[0] ?? 0);
      this.rightPad = Number(rawPadding[1] ?? 0);
    } else {
      const pad = Number(rawPadding || 0);
      this.leftPad = pad;
      this.rightPad = pad;
    }
  }

  call(inputs) {
    const x = Array.isArray(inputs) ? inputs[0] : inputs;
    return tf.pad(x, [
      [0, 0],
      [this.leftPad, this.rightPad],
      [0, 0],
    ]);
  }

  computeOutputShape(inputShape) {
    if (!Array.isArray(inputShape) || inputShape.length !== 3 || Array.isArray(inputShape[0])) {
      return inputShape;
    }

    const shape = inputShape;
    const batch = shape[0];
    const steps = shape[1] == null ? null : shape[1] + this.leftPad + this.rightPad;
    const channels = shape[2];
    return [batch, steps, channels];
  }

  getConfig() {
    return {
      ...super.getConfig(),
      padding: [this.leftPad, this.rightPad],
    };
  }

  static get className() {
    return "ZeroPadding1D";
  }
}

tf.serialization.registerClass(ZeroPadding1D);

function concatArrayBuffers(buffers) {
  let totalLength = 0;
  for (const b of buffers) {
    totalLength += b.byteLength;
  }
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const b of buffers) {
    result.set(new Uint8Array(b), offset);
    offset += b.byteLength;
  }
  return result.buffer;
}
function deepCloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function patchLegacyModelConfig(modelJson, convPaddingMode) {
  const layers = modelJson?.modelTopology?.model_config?.config?.layers;
  if (!Array.isArray(layers)) return modelJson;

  const patchedLayers = [];

  for (let i = 0; i < layers.length; i += 1) {
    const layer = layers[i];
    const cfg = layer?.config;
    if (!cfg) {
      patchedLayers.push(layer);
      continue;
    }

    if (layer.class_name === "Conv1D") {
      if (Array.isArray(cfg.kernel_size) && cfg.kernel_size.length === 1) {
        cfg.kernel_size = cfg.kernel_size[0];
      }
      if (Array.isArray(cfg.strides) && cfg.strides.length === 1) {
        cfg.strides = cfg.strides[0];
      }
      if (Array.isArray(cfg.dilation_rate) && cfg.dilation_rate.length === 1) {
        cfg.dilation_rate = cfg.dilation_rate[0];
      }

      const isCausal = cfg.padding === "causal";
      if (convPaddingMode === "causal_emulated" && isCausal) {
        const kernel = Number(cfg.kernel_size || 1);
        const dilation = Number(cfg.dilation_rate || 1);
        const leftPad = Math.max(0, (kernel - 1) * dilation);
        const padName = `${cfg.name}_causal_pad`;

        const padLayer = {
          class_name: "ZeroPadding1D",
          config: {
            name: padName,
            trainable: true,
            dtype: cfg.dtype || "float32",
            padding: [leftPad, 0],
          },
          name: padName,
          inbound_nodes: layer.inbound_nodes,
        };

        cfg.padding = "valid";
        layer.inbound_nodes = [[[padName, 0, 0, {}]]];
        patchedLayers.push(padLayer);
      } else if (convPaddingMode === "same") {
        cfg.padding = "same";
      } else {
        cfg.padding = isCausal ? "causal" : cfg.padding;
      }

      if (cfg.data_format === "channels_last") {
        cfg.data_format = "channelsLast";
      }
    }

    if (layer.class_name === "BatchNormalization" && Array.isArray(cfg.axis) && cfg.axis.length === 1) {
      cfg.axis = cfg.axis[0];
    }

    if (layer.class_name === "SpatialDropout1D") {
      delete cfg.noise_shape;
    }

    if (layer.class_name === "TimeDistributed" && cfg.layer?.class_name === "BatchNormalization") {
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

async function loadPatchedModel(modelUrl) {
  try {
    await tf.setBackend("cpu");
    console.log("Forced TensorFlow.js CPU backend for ASL recognition.");
  } catch (backendError) {
    console.warn("Failed to set backend to 'cpu', trying to continue with default backend:", backendError);
  }
  const modelResponse = await fetch(modelUrl);
  if (!modelResponse.ok) {
    throw new Error(`Failed to load model config: ${modelResponse.statusText}`);
  }

  const originalModelJson = await modelResponse.json();
  const paddingsToTry = ["causal_emulated", "same"];

  let lastError = null;
  for (let p = 0; p < paddingsToTry.length; p += 1) {
    const convPaddingMode = paddingsToTry[p];
    try {
      const modelJson = patchLegacyModelConfig(deepCloneJson(originalModelJson), convPaddingMode);
      const loadedModel = await loadPatchedModelFromJson(modelJson, modelUrl);

      // Validate a full forward pass immediately to catch residual shape issues.
      const probe = tf.zeros([1, SEQ_LEN, 159], "float32");
      const out = loadedModel.predict(probe);
      await out.data();
      probe.dispose();
      out.dispose();

      console.log(`✓ Model loaded using ${convPaddingMode} padding mode`);
      return loadedModel;
    } catch (err) {
      lastError = err;
      console.warn(`Model load failed with conv padding '${convPaddingMode}':`, err);
    }
  }

  throw lastError || new Error("Unable to load model with patched configs.");
}

async function loadPatchedModelFromJson(modelJson, modelUrl) {
  const manifest = modelJson.weightsManifest;
  if (!Array.isArray(manifest) || manifest.length === 0) {
    throw new Error("Invalid model weights manifest.");
  }

  const modelBase = new URL(modelUrl, window.location.href);
  const allSpecs = [];
  const shardBuffers = [];

  for (let i = 0; i < manifest.length; i += 1) {
    const group = manifest[i];
    if (Array.isArray(group.weights)) {
      for (let j = 0; j < group.weights.length; j += 1) {
        allSpecs.push(group.weights[j]);
      }
    }

    const paths = Array.isArray(group.paths) ? group.paths : [];
    for (let j = 0; j < paths.length; j += 1) {
      const weightUrl = new URL(paths[j], modelBase).toString();
      const weightRes = await fetch(weightUrl);
      if (!weightRes.ok) {
        throw new Error(`Failed to load weight shard: ${paths[j]}`);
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

function extractKeypoints(results) {
  const kp = new Float32Array(FEATURE_SIZE);
  let offset = 0;

  // Pose keypoints
  if (results.poseLandmarks) {
    for (const idx of POSE_INDICES) {
      const lm = results.poseLandmarks[idx];
      if (lm) {
        kp[offset] = lm.x;
        kp[offset + 1] = lm.y;
        kp[offset + 2] = lm.z;
        kp[offset + 3] = lm.visibility ?? 1.0;
      }
      offset += 4;
    }
  } else {
    offset += POSE_INDICES.length * 4;
  }

  // Left Hand keypoints
  if (results.leftHandLandmarks) {
    for (const lm of results.leftHandLandmarks) {
      kp[offset] = lm.x;
      kp[offset + 1] = lm.y;
      kp[offset + 2] = lm.z;
      offset += 3;
    }
  } else {
    offset += 21 * 3;
  }

  // Right Hand keypoints
  if (results.rightHandLandmarks) {
    for (const lm of results.rightHandLandmarks) {
      kp[offset] = lm.x;
      kp[offset + 1] = lm.y;
      kp[offset + 2] = lm.z;
      offset += 3;
    }
  } else {
    offset += 21 * 3;
  }

  // Extra face keypoints (lips)
  if (results.faceLandmarks) {
    for (const idx of MOVE_INDICES) {
      const lm = results.faceLandmarks[idx];
      if (lm) {
        kp[offset] = lm.x;
        kp[offset + 1] = lm.y;
        kp[offset + 2] = lm.z;
      }
      offset += 3;
    }
  } else {
    offset += MOVE_INDICES.length * 3;
  }

  return kp;
}

function calculateMotion(current, previous) {
  if (!previous) return 0.0;
  let sum = 0.0;
  let count = 0;
  for (let i = 0; i < current.length; i += 1) {
    if (current[i] !== 0.0 && previous[i] !== 0.0) {
      const diff = current[i] - previous[i];
      sum += diff * diff;
      count += 1;
    }
  }
  return count > 0 ? Math.sqrt(sum / count) : 0.0;
}

function pushWithMax(arr, val, max) {
  arr.push(val);
  while (arr.length > max) {
    arr.shift();
  }
}

function getMode(arr) {
  const counts = {};
  let maxCount = 0;
  let mode = arr[0];
  for (const val of arr) {
    counts[val] = (counts[val] ?? 0) + 1;
    if (counts[val] > maxCount) {
      maxCount = counts[val];
      mode = val;
    }
  }
  return mode;
}

export default function SignRecognition({ roomCode, onPrediction, fallbackStream, sendMessage }) {
  const onPredictionRef = useRef(onPrediction);
  const sendMessageRef = useRef(sendMessage);

  useEffect(() => {
    onPredictionRef.current = onPrediction;
  }, [onPrediction]);

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  const [status, setStatus] = useState("Initializing sign recognition...");
  const [latestPrediction, setLatestPrediction] = useState("...");
  const [debugInfo, setDebugInfo] = useState({
    handsDetected: false,
    motionDetected: false,
    confidence: 0,
    predictedIndex: -1,
    emittedAt: "--:--:--",
  });

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const modelRef = useRef(null);
  const labelsRef = useRef([]);
  const holisticRef = useRef(null);
  const streamRef = useRef(null);
  const ownsStreamRef = useRef(false);
  const sequenceRef = useRef([]);
  const predictionBufferRef = useRef([]);
  const isInferencingRef = useRef(false);
  const animationFrameRef = useRef(null);
  const mountedRef = useRef(false);
  const lastEmitRef = useRef(null);
  const previousRawRef = useRef(null);
  const lastConfidenceRef = useRef(0);
  const lastPredIndexRef = useRef(-1);
  const debugUpdateAtRef = useRef(0);
  const holisticRetryRef = useRef(0);
  const holisticBaseIndexRef = useRef(0);
  const initSessionRef = useRef(0);
  const reinitializingHolisticRef = useRef(false);
  const stopProcessingRef = useRef(false);
  const holisticBusyRef = useRef(false);

  const mirrorCanvas = useMemo(() => document.createElement("canvas"), []);
  const inferenceCanvas = useMemo(() => document.createElement("canvas"), []);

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

    const ctx = inferenceCanvas.getContext("2d");
    if (!ctx) return video;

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
    stopProcessingRef.current = false;
    const sessionId = Date.now();
    initSessionRef.current = sessionId;

    const start = async () => {
      try {
        setStatus("Loading labels...");
        const labelRes = await fetch(LABELS_URL);
        if (!labelRes.ok) {
          throw new Error(`Labels loading failed: ${labelRes.statusText}`);
        }
        const labelText = await labelRes.text();
        labelsRef.current = labelText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);

        setStatus("Loading model weights...");
        const model = await loadPatchedModel(MODEL_URL);
        modelRef.current = model;

        setStatus("Setting up camera...");
        let webcamStream = fallbackStream;
        if (!webcamStream || webcamStream.getVideoTracks().length === 0) {
          setStatus("Waiting for meeting camera stream to connect...");
          return;
        }

        streamRef.current = webcamStream;
        if (videoRef.current) {
          videoRef.current.srcObject = webcamStream;
          await videoRef.current.play().catch((err) => {
            console.warn("Video play error:", err);
          });
        }

        if (initSessionRef.current !== sessionId) {
          return;
        }

        await initHolistic(sessionId);
      } catch (err) {
        if (initSessionRef.current === sessionId) {
          setStatus(`Startup failed: ${err.message}`);
          console.error(err);
        }
      }
    };

    const initHolistic = async (sId) => {
      if (!mountedRef.current || sId !== initSessionRef.current) {
        return;
      }

      setStatus("Configuring MediaPipe Holistic...");
      const baseDir = MP_HOLISTIC_BASES[holisticBaseIndexRef.current];

      try {
        const mpHolistic = await import("@mediapipe/holistic");
        const HolisticClass = mpHolistic.Holistic || mpHolistic["Holistic"] || mpHolistic.default?.Holistic || window.Holistic;
        if (!HolisticClass) {
          throw new Error("Holistic class not found in mediape module.");
        }
        const holistic = new HolisticClass({
          locateFile: (file) => resolveHolisticAsset(baseDir, file),
        });

        holistic.setOptions({
          modelComplexity: 1,
          smoothLandmarks: true,
          minDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });

        holistic.onResults((results) => {
          holisticBusyRef.current = false;
          if (!mountedRef.current || sId !== initSessionRef.current || stopProcessingRef.current) {
            return;
          }
          try {
            processResults(results);
            drawPreview(results);
          } catch (e) {
            console.error("Results process error:", e);
          }
        });

        holisticRef.current = holistic;
        setStatus("Active and tracking signs...");
        console.log(`✓ Holistic initialized using base path: ${baseDir}`);

        // Start capture loop
        requestAnimationFrame(processFrame);
      } catch (err) {
        console.warn(`Holistic failed for path: ${baseDir}`, err);
        if (sId !== initSessionRef.current) return;

        if (holisticBaseIndexRef.current + 1 < MP_HOLISTIC_BASES.length) {
          holisticBaseIndexRef.current += 1;
          holisticRetryRef.current = 0;
          await initHolistic(sId);
        } else if (holisticRetryRef.current < MAX_HOLISTIC_RETRIES) {
          holisticRetryRef.current += 1;
          setStatus(`Retrying Holistic initialization (${holisticRetryRef.current})...`);
          await new Promise((resolve) => setTimeout(resolve, 1500));
          await initHolistic(sId);
        } else {
          setStatus("Failed to load holistic model.");
        }
      }
    };

    const processFrame = async () => {
      if (
        !mountedRef.current ||
        sessionId !== initSessionRef.current ||
        stopProcessingRef.current
      ) {
        return;
      }

      const video = videoRef.current;
      const holistic = holisticRef.current;

      if (video && holistic && video.readyState >= 2 && !holisticBusyRef.current) {
        const frameInput = getMirroredInputFrame();
        if (frameInput) {
          try {
            holisticBusyRef.current = true;
            await holistic.send({ image: frameInput });
          } catch (err) {
            holisticBusyRef.current = false;
            console.error("Holistic frame dispatch failed:", err);
            handleHolisticRuntimeCrash();
            return;
          }
        }
      }

      animationFrameRef.current = requestAnimationFrame(processFrame);
    };

    const handleHolisticRuntimeCrash = () => {
      if (reinitializingHolisticRef.current) {
        return;
      }
      reinitializingHolisticRef.current = true;
      setStatus("Recovering tracking tracker...");

      if (holisticBaseIndexRef.current + 1 < MP_HOLISTIC_BASES.length) {
        holisticBaseIndexRef.current += 1;
        holisticRetryRef.current = 0;
      } else {
        holisticRetryRef.current += 1;
      }

      setTimeout(async () => {
        if (!mountedRef.current || sessionId !== initSessionRef.current) {
          return;
        }
        try {
          if (holisticRef.current) {
            await holisticRef.current.close().catch(() => {});
          }
        } catch {}

        holisticRef.current = null;
        holisticBusyRef.current = false;
        reinitializingHolisticRef.current = false;

        if (holisticRetryRef.current <= MAX_HOLISTIC_RETRIES) {
          await initHolistic(sessionId);
        } else {
          setStatus("Failed to load holistic model.");
        }
      }, 2000);
    };

    const processResults = async (results) => {
      const handsDetected = !!(results.leftHandLandmarks || results.rightHandLandmarks);
      const kp = extractKeypoints(results);

      const motion = calculateMotion(kp, previousRawRef.current);
      previousRawRef.current = kp;

      const motionDetected = motion > MOTION_THRESHOLD;

      const now = Date.now();
      if (now - debugUpdateAtRef.current > 150) {
        setDebugInfo({
          handsDetected,
          motionDetected,
          confidence: lastConfidenceRef.current,
          predictedIndex: lastPredIndexRef.current,
          emittedAt: debugInfo.emittedAt,
        });
        debugUpdateAtRef.current = now;
      }

      if (!handsDetected || !motionDetected) {
        sequenceRef.current = [];
        predictionBufferRef.current = [];
        setLatestPrediction("---");
        return;
      }

      sequenceRef.current.push(kp);
      if (sequenceRef.current.length > SEQ_LEN) {
        sequenceRef.current.shift();
      }

      if (sequenceRef.current.length === SEQ_LEN && !isInferencingRef.current && modelRef.current) {
        isInferencingRef.current = true;
        void runInference();
      }
    };

    const runInference = async () => {
      try {
        const model = modelRef.current;
        if (!model) return;

        const seqTensor = tf.tensor2d(sequenceRef.current);
        const inputTensor = seqTensor.expandDims(0); // [1, 30, 159]

        const predTensor = model.predict(inputTensor);
        const probs = await predTensor.data();

        seqTensor.dispose();
        inputTensor.dispose();
        predTensor.dispose();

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
          setLatestPrediction("---");
          return;
        }

        if (maxConf < CONFIDENCE_THRESHOLD) {
          setLatestPrediction("LISTENING...");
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

        const emitNow = Date.now();
        const lastEmit = lastEmitRef.current;
        const shouldEmit =
          !lastEmit ||
          lastEmit.text !== normalizedText ||
          emitNow - lastEmit.ts >= EMIT_COOLDOWN_MS;

        if (shouldEmit) {
          if (sendMessageRef.current) {
            sendMessageRef.current("sign-text", { text: normalizedText });
          }
          onPredictionRef.current?.(normalizedText);
          lastEmitRef.current = { text: normalizedText, ts: emitNow };

          setDebugInfo((prev) => ({
            ...prev,
            emittedAt: new Date(emitNow).toLocaleTimeString(),
          }));
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Inference failed.";
        setStatus(`Inference error: ${message}`);
      } finally {
        isInferencingRef.current = false;
      }
    };

    const drawPreview = (results) => {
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

      const mirrorCtx = mirrorCanvas.getContext("2d");
      const ctx = canvas.getContext("2d");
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

      const drawPoints = (landmarks, color) => {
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

      drawPoints(results.leftHandLandmarks, "#00e27d");
      drawPoints(results.rightHandLandmarks, "#ffd54f");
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
        holisticRef.current.close().catch(() => {});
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
  }, [fallbackStream, inferenceCanvas, mirrorCanvas, roomCode]);

  return (
    <div className="h-full bg-black rounded-2xl overflow-hidden relative border border-white/[0.08] shadow-lg shadow-black/50 animate-fade-in-up">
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
        <div>hands: {debugInfo.handsDetected ? "yes" : "no"}</div>
        <div>motion: {debugInfo.motionDetected ? "yes" : "no"}</div>
        <div>conf: {(debugInfo.confidence * 100).toFixed(1)}%</div>
        <div>idx: {debugInfo.predictedIndex >= 0 ? debugInfo.predictedIndex : "--"}</div>
        <div>emit: {debugInfo.emittedAt}</div>
      </div>
    </div>
  );
}
