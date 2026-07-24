const MODEL_URL = "./model/model.json?v=13";
const LABELS_URL = "./model/labels.txt";
const MP_HOLISTIC_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/holistic@0.5.1675471629";

const SEQ_LEN = 30;
const CONF_THRESHOLD = 0.85;
const MOTION_THRESHOLD = 0.005;
const IDLE_INDEX = 40;

const POSE_INDICES = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26];
const MOVE_INDICES = [0, 21, 45, 46];

const videoEl = document.getElementById("video");
const overlayEl = document.getElementById("overlay");
const predictionEl = document.getElementById("prediction");
const confidenceEl = document.getElementById("confidence");
const fpsEl = document.getElementById("fps");
const statusEl = document.getElementById("statusText");

const overlayCtx = overlayEl.getContext("2d");
const inferenceCanvas = document.createElement("canvas");
const inferenceCtx = inferenceCanvas.getContext("2d");

let model;
let labels = [];
let stream;
let holistic;
let holisticInitialized = false;

const sequence = [];
const predBuffer = [];
let previousRaw = null;

let isInferenceRunning = false;
let displayText = "READY (41 WORDS)...";
let confidenceText = "";
let activeTfBackend = "unknown";

function getBackendOverride() {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = (params.get("backend") || "").toLowerCase();
  const valid = ["webgl", "wasm", "cpu"];
  if (valid.includes(fromQuery)) return fromQuery;
  return null;
}

const frameTimes = [];
const MAX_FPS_WINDOW = 30;

class ZeroPadding1D extends tf.layers.Layer {
  constructor(config) {
    super(config || {});
    const rawPadding = (config && config.padding) != null ? config.padding : [1, 1];
    if (Array.isArray(rawPadding)) {
      this.leftPad = Number(rawPadding[0] || 0);
      this.rightPad = Number(rawPadding[1] || 0);
    } else {
      const p = Number(rawPadding || 0);
      this.leftPad = p;
      this.rightPad = p;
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
    if (!Array.isArray(inputShape) || inputShape.length !== 3) {
      return inputShape;
    }

    const batch = inputShape[0];
    const steps = inputShape[1] == null ? null : inputShape[1] + this.leftPad + this.rightPad;
    const channels = inputShape[2];
    return [batch, steps, channels];
  }

  getConfig() {
    const base = super.getConfig();
    return {
      ...base,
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
  for (let i = 0; i < buffers.length; i += 1) {
    totalLength += buffers[i].byteLength;
  }

  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (let i = 0; i < buffers.length; i += 1) {
    const view = new Uint8Array(buffers[i]);
    merged.set(view, offset);
    offset += view.byteLength;
  }
  return merged.buffer;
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
      // Normalize legacy scalar-like fields to improve TFJS compatibility.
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
  const modelResponse = await fetch(modelUrl);
  if (!modelResponse.ok) {
    throw new Error(`Failed to load model manifest from ${modelUrl}`);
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

      setStatus(`Model loaded (${convPaddingMode} conv padding).`);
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

function pushWithMax(arr, value, maxLen) {
  arr.push(value);
  if (arr.length > maxLen) arr.shift();
}

function setStatus(text) {
  statusEl.textContent = text;
}

async function initTfBackend() {
  // Prefer WebGL for speed; fallback to WASM/CPU for browsers where WebGL is unavailable or unstable.
  const defaultOrder = ["webgl", "wasm", "cpu"];
  const override = getBackendOverride();
  const backendsToTry = override
    ? [override, ...defaultOrder.filter((b) => b !== override)]
    : defaultOrder;
  let lastErr = null;

  for (let i = 0; i < backendsToTry.length; i += 1) {
    const backend = backendsToTry[i];
    try {
      const ok = await tf.setBackend(backend);
      if (!ok) continue;
      await tf.ready();
      activeTfBackend = tf.getBackend() || backend;
      return;
    } catch (err) {
      lastErr = err;
      console.warn(`Failed to initialize tf backend '${backend}':`, err);
    }
  }

  throw lastErr || new Error("Unable to initialize TensorFlow.js backend.");
}

async function loadLabels() {
  const res = await fetch(LABELS_URL);
  if (!res.ok) {
    throw new Error(`Failed to load labels from ${LABELS_URL}`);
  }
  const txt = await res.text();
  return txt
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeHand(hand) {
  let nonZero = false;
  for (let i = 0; i < hand.length; i += 1) {
    if (hand[i][0] !== 0 || hand[i][1] !== 0 || hand[i][2] !== 0) {
      nonZero = true;
      break;
    }
  }
  if (!nonZero) return hand.map((p) => [p[0], p[1], p[2]]);

  const wrist = hand[0];
  const shifted = hand.map((p) => [p[0] - wrist[0], p[1] - wrist[1], p[2] - wrist[2]]);

  let maxDist = 0;
  for (let i = 0; i < shifted.length; i += 1) {
    const p = shifted[i];
    const d = Math.hypot(p[0], p[1], p[2]);
    if (d > maxDist) maxDist = d;
  }

  if (maxDist > 0) {
    for (let i = 0; i < shifted.length; i += 1) {
      shifted[i][0] /= maxDist;
      shifted[i][1] /= maxDist;
      shifted[i][2] /= maxDist;
    }
  }
  return shifted;
}

function normalizeHolistic(frameLandmarks) {
  const frame = Array.from(frameLandmarks);

  const hand1 = [];
  const hand2 = [];
  const pose = [];

  for (let i = 0; i < 21; i += 1) {
    const b = i * 3;
    hand1.push([frame[b], frame[b + 1], frame[b + 2]]);
  }

  for (let i = 0; i < 21; i += 1) {
    const b = 63 + i * 3;
    hand2.push([frame[b], frame[b + 1], frame[b + 2]]);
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
    pose[1][2] - pose[2][2]
  );
  const scaleFactor = shoulderWidth > 0.01 ? 1.0 / shoulderWidth : 1.0;

  const normalized = new Float32Array(159);

  const nh1 = normalizeHand(hand1);
  const nh2 = normalizeHand(hand2);

  for (let i = 0; i < 21; i += 1) {
    const b = i * 3;
    normalized[b] = nh1[i][0];
    normalized[b + 1] = nh1[i][1];
    normalized[b + 2] = nh1[i][2];
  }

  for (let i = 0; i < 21; i += 1) {
    const b = 63 + i * 3;
    normalized[b] = nh2[i][0];
    normalized[b + 1] = nh2[i][1];
    normalized[b + 2] = nh2[i][2];
  }

  const hand1NonZero = hand1.some((p) => p[0] !== 0 || p[1] !== 0 || p[2] !== 0);
  const hand2NonZero = hand2.some((p) => p[0] !== 0 || p[1] !== 0 || p[2] !== 0);

  if (hand1NonZero) {
    normalized[126] = (hand1[0][0] - center[0]) * scaleFactor;
    normalized[127] = (hand1[0][1] - center[1]) * scaleFactor;
    normalized[128] = (hand1[0][2] - center[2]) * scaleFactor;
  }
  if (hand2NonZero) {
    normalized[129] = (hand2[0][0] - center[0]) * scaleFactor;
    normalized[130] = (hand2[0][1] - center[1]) * scaleFactor;
    normalized[131] = (hand2[0][2] - center[2]) * scaleFactor;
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

function detectMotion(currentRaw, previousRawLocal) {
  if (!currentRaw || !previousRawLocal) return true;

  const pointsCurrent = [];
  const pointsPrev = [];

  for (let i = 0; i < currentRaw.length; i += 3) {
    pointsCurrent.push([currentRaw[i], currentRaw[i + 1], currentRaw[i + 2]]);
    pointsPrev.push([previousRawLocal[i], previousRawLocal[i + 1], previousRawLocal[i + 2]]);
  }

  let sumSq = 0;
  for (let i = 0; i < MOVE_INDICES.length; i += 1) {
    const idx = MOVE_INDICES[i];
    const dc0 = pointsCurrent[idx][0] - pointsPrev[idx][0];
    const dc1 = pointsCurrent[idx][1] - pointsPrev[idx][1];
    const dc2 = pointsCurrent[idx][2] - pointsPrev[idx][2];
    sumSq += dc0 * dc0 + dc1 * dc1 + dc2 * dc2;
  }

  return Math.sqrt(sumSq) > MOTION_THRESHOLD;
}

function extractHolistic159(results) {
  const pose = results.poseLandmarks;
  if (!pose) return null;

  const out = new Float32Array(159);
  let cursor = 0;

  for (let i = 0; i < 21; i += 1) {
    const lm = results.leftHandLandmarks ? results.leftHandLandmarks[i] : null;
    if (lm) {
      out[cursor] = lm.x;
      out[cursor + 1] = lm.y;
      out[cursor + 2] = lm.z;
    }
    cursor += 3;
  }

  for (let i = 0; i < 21; i += 1) {
    const lm = results.rightHandLandmarks ? results.rightHandLandmarks[i] : null;
    if (lm) {
      out[cursor] = lm.x;
      out[cursor + 1] = lm.y;
      out[cursor + 2] = lm.z;
    }
    cursor += 3;
  }

  for (let i = 0; i < POSE_INDICES.length; i += 1) {
    const lm = pose[POSE_INDICES[i]];
    out[cursor] = lm.x;
    out[cursor + 1] = lm.y;
    out[cursor + 2] = lm.z;
    cursor += 3;
  }

  return out;
}

function getMode(values) {
  const counts = new Map();
  let bestVal = values[0];
  let bestCount = 0;

  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    const c = (counts.get(v) || 0) + 1;
    counts.set(v, c);
    if (c > bestCount) {
      bestCount = c;
      bestVal = v;
    }
  }
  return bestVal;
}

async function runInferenceFromSequence(results, motionDetected) {
  if (sequence.length !== SEQ_LEN || isInferenceRunning) return;

  const hasHands = Boolean(results.leftHandLandmarks || results.rightHandLandmarks);

  if (!(hasHands || motionDetected)) {
    displayText = "STILL";
    confidenceText = "";
    return;
  }

  isInferenceRunning = true;
  try {
    const inputArray = new Float32Array(SEQ_LEN * 159);
    for (let i = 0; i < SEQ_LEN; i += 1) {
      inputArray.set(sequence[i], i * 159);
    }

    const probs = tf.tidy(() => {
      const x = tf.tensor(inputArray, [1, SEQ_LEN, 159], "float32");
      const y = model.predict(x);
      // dataSync must be used inside tidy; async data() is not allowed here.
      return Float32Array.from(y.dataSync());
    });

    let idx = 0;
    let conf = probs[0];
    for (let i = 1; i < probs.length; i += 1) {
      if (probs[i] > conf) {
        conf = probs[i];
        idx = i;
      }
    }

    if (idx === IDLE_INDEX) {
      displayText = "---";
      confidenceText = "";
      return;
    }

    if (conf >= CONF_THRESHOLD) {
      pushWithMax(predBuffer, idx, 5);
      if (predBuffer.length >= 3) {
        const stableIdx = getMode(predBuffer);
        displayText = (labels[stableIdx] || `Class_${stableIdx}`).toUpperCase();
        confidenceText = `${(conf * 100).toFixed(1)}%`;
      }
    } else {
      displayText = "LISTENING...";
      confidenceText = "";
    }
  } finally {
    isInferenceRunning = false;
  }
}

function drawLandmarks(results) {
  overlayCtx.clearRect(0, 0, overlayEl.width, overlayEl.height);

  overlayCtx.save();
  overlayCtx.translate(overlayEl.width, 0);
  overlayCtx.scale(-1, 1);

  if (results.poseLandmarks) {
    drawConnectors(overlayCtx, results.poseLandmarks, POSE_CONNECTIONS, {
      color: "#37b8ff",
      lineWidth: 2,
    });
  }

  if (results.leftHandLandmarks) {
    drawConnectors(overlayCtx, results.leftHandLandmarks, HAND_CONNECTIONS, {
      color: "#00e27d",
      lineWidth: 2,
    });
  }

  if (results.rightHandLandmarks) {
    drawConnectors(overlayCtx, results.rightHandLandmarks, HAND_CONNECTIONS, {
      color: "#ffd54f",
      lineWidth: 2,
    });
  }

  overlayCtx.restore();
}

function updateHud(fps) {
  predictionEl.textContent = displayText;
  confidenceEl.textContent = confidenceText || "-";
  fpsEl.textContent = fps.toFixed(1);
}

function syncCanvasToVideo() {
  const w = videoEl.videoWidth;
  const h = videoEl.videoHeight;
  if (!w || !h) return;

  if (overlayEl.width !== w || overlayEl.height !== h) {
    overlayEl.width = w;
    overlayEl.height = h;
  }

  if (inferenceCanvas.width !== w || inferenceCanvas.height !== h) {
    inferenceCanvas.width = w;
    inferenceCanvas.height = h;
  }
}

function getMirroredInputFrame() {
  const w = inferenceCanvas.width;
  const h = inferenceCanvas.height;
  if (!w || !h) return videoEl;

  inferenceCtx.save();
  inferenceCtx.clearRect(0, 0, w, h);
  inferenceCtx.translate(w, 0);
  inferenceCtx.scale(-1, 1);
  inferenceCtx.drawImage(videoEl, 0, 0, w, h);
  inferenceCtx.restore();

  return inferenceCanvas;
}

async function startCamera() {
  stream = await navigator.mediaDevices.getUserMedia({
    video: {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      facingMode: "user",
    },
    audio: false,
  });

  videoEl.srcObject = stream;
  await videoEl.play();
}

async function initHolistic() {
  holistic = new Holistic({
    locateFile: (file) => `${MP_HOLISTIC_CDN}/${file}`,
  });

  holistic.setOptions({
    staticImageMode: false,
    modelComplexity: 1,
    smoothLandmarks: true,
    enableSegmentation: false,
    smoothSegmentation: false,
    refineFaceLandmarks: false,
    minDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });

  holistic.onResults((results) => {
    onResults(results).catch((err) => {
      console.error(err);
      setStatus(`Processing error: ${err.message}`);
    });
  });

  holisticInitialized = true;
}

async function processFrame() {
  const t0 = performance.now();

  syncCanvasToVideo();
  if (holisticInitialized) {
    const frame = getMirroredInputFrame();
    try {
      await holistic.send({ image: frame });
    } catch (err) {
      console.warn("Holistic send warning:", err.message);
      setStatus(`Holistic warning: ${err.message}`);
    }
  }

  const dt = (performance.now() - t0) / 1000;
  pushWithMax(frameTimes, dt, MAX_FPS_WINDOW);

  const total = frameTimes.reduce((acc, v) => acc + v, 0);
  const fps = total > 0 ? frameTimes.length / total : 0;
  updateHud(fps);

  requestAnimationFrame(processFrame);
}

async function onResults(results) {
  drawLandmarks(results);

  const frameLandmarks = extractHolistic159(results);
  const motionDetected = detectMotion(frameLandmarks, previousRaw);
  previousRaw = frameLandmarks ? new Float32Array(frameLandmarks) : null;

  if (frameLandmarks) {
    const normalized = normalizeHolistic(frameLandmarks);
    pushWithMax(sequence, normalized, SEQ_LEN);
    await runInferenceFromSequence(results, motionDetected);
  }
}

async function init() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error("getUserMedia is not supported in this browser.");
  }

  setStatus("Initializing TensorFlow backend...");
  await initTfBackend();

  setStatus("Loading TensorFlow.js model...");
  model = await loadPatchedModel(MODEL_URL);

  setStatus("Loading labels...");
  labels = await loadLabels();

  setStatus("Initializing MediaPipe Holistic...");
  await initHolistic();

  setStatus("Starting camera...");
  await startCamera();

  setStatus(`Running on ${activeTfBackend}. Show signs to the camera.`);
  requestAnimationFrame(processFrame);
}

init().catch((err) => {
  console.error(err);
  setStatus(`Initialization failed: ${err.message}`);
});
