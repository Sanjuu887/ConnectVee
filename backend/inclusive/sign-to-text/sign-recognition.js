import { SignClassifier } from './sign-classifier.js';
import { FRAME_COUNT, hasHand, readLandmarks } from './sign-features.js';

const SAMPLE_INTERVAL = 1000 / 12;
const WINDOW_MS = 2500;
const PREDICT_INTERVAL = 280;
const MIN_SCORE = 0.55;
const MIN_MARGIN = 0.12;
const assetRoot = new URL('./mediapipe/', import.meta.url);
const trackerCdn = new URL('https://cdn.jsdelivr.net/npm/@mediapipe/holistic@0.5.1675471629/');
let assets;

function loadAssets() {
  if (!assets) {
    const script = new Promise((resolve, reject) => {
      if (window.Holistic) { resolve(); return; }
      const loader = document.createElement('script');
      loader.src = new URL('holistic.js', assetRoot).href;
      loader.onload = resolve;
      loader.onerror = () => { loader.remove(); reject(new Error('The MediaPipe tracker could not be downloaded.')); };
      document.head.append(loader);
    });
    const localRuntime = fetch(new URL('pose_landmark_full.tflite', assetRoot), { method: 'HEAD' })
      .then(response => response.ok && Number(response.headers.get('content-length')) === 6440512)
      .catch(() => false);
    assets = Promise.all([SignClassifier.load(), script, localRuntime]).then(([model, , local]) => ({ model, local })).catch(error => {
      assets = null;
      throw error;
    });
  }
  return assets;
}

export function epochNow() {
  return performance.timeOrigin + performance.now();
}

function videoReady(video, event, signal) {
  return new Promise((resolve, reject) => {
    const finish = error => {
      clearTimeout(timeout);
      video.removeEventListener(event, success);
      video.removeEventListener('error', failure);
      signal.removeEventListener('abort', failure);
      if (error) reject(error);
      else resolve();
    };
    const success = () => finish();
    const failure = () => finish(new Error('Could not decode the selected video.'));
    const timeout = setTimeout(failure, 8000);
    video.addEventListener(event, success, { once: true });
    video.addEventListener('error', failure, { once: true });
    signal.addEventListener('abort', failure, { once: true });
    if (signal.aborted) failure();
  });
}

export class SignRecognition {
  constructor({ camera, player, status, publish }) {
    this.camera = camera;
    this.player = player;
    this.status = status;
    this.publish = publish;
    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d', { alpha: false });
    this.frames = [];
    this.initialize();
  }

  initialize() {
    if (this.ready || this.closed) return;
    this.status('Loading the sign model and hand tracker…');
    this.ready = loadAssets().then(async ({ model, local }) => {
      if (this.closed) return;
      this.model = model;
      this.tracker = new window.Holistic({ locateFile: file => {
        const binary = /\.(?:data|wasm|tflite)$/.test(file);
        return new URL(file, binary && !local ? trackerCdn : assetRoot).href;
      } });
      this.tracker.setOptions({ modelComplexity: 1, selfieMode: false, smoothLandmarks: true,
        refineFaceLandmarks: false, minDetectionConfidence: 0.45, minTrackingConfidence: 0.45 });
      this.tracker.onResults(results => {
        this.points = readLandmarks(results, this.canvas.width, this.canvas.height);
      });
      await this.tracker.initialize();
      if (this.closed) return;
      this.status(this.source?.kind === 'camera' ? 'Ready. Show your hands and perform one sign.' : 'Turn on your camera or test a saved sign clip.');
      this.timer = setInterval(() => this.tick(), SAMPLE_INTERVAL);
    }).catch(async () => {
      if (!this.closed) {
        this.status('Sign recognition could not start. Check your connection and try again in a browser with WebGL.');
        this.ready = null;
      }
      await this.tracker?.close().catch(() => {});
      this.tracker = null;
    });
  }

  setSource(kind, video) {
    if (this.source?.video === video || (!this.source && !video)) return;
    this.source = video ? { kind, video, lastTime: -1, lastPrediction: -Infinity } : null;
    this.frames = [];
    this.lastWord = '';
    this.lastEmitAt = -Infinity;
    this.neutralStreak = 0;
    this.candidate = null;
    this.lastHandAt = -Infinity;
  }

  setCamera(active) {
    if (this.closed) return;
    const changed = this.cameraActive !== active;
    this.cameraActive = active;
    if (this.clipUrl || !changed) return;
    this.setSource('camera', active ? this.camera : null);
    if (active) {
      this.initialize();
      if (this.timer) this.status('Ready. Show your hands and perform one sign.');
    } else if (this.timer) this.status('Turn on your camera or test a saved sign clip.');
  }

  async testClip(file) {
    if (this.closed) return;
    this.releaseClip();
    this.initialize();
    const url = URL.createObjectURL(file);
    this.clipUrl = url;
    this.clipAbort = new AbortController();
    const { signal } = this.clipAbort;
    this.player.hidden = false;
    this.status('Preparing the saved clip…');
    this.setSource('clip', this.player);
    const source = this.source;
    try {
      const metadata = videoReady(this.player, 'loadeddata', signal);
      this.player.src = url;
      await Promise.all([metadata, this.ready]);
      if (this.closed || this.source !== source) return;
      if (!this.timer) { this.releaseClip(); return; }
      const { duration } = this.player;
      if (!Number.isFinite(duration) || duration <= 0) throw new Error('The saved clip has no duration.');
      this.status('Tracking the saved sign clip…');
      const end = Math.max(0, duration - 0.04);
      for (let index = 0; index < FRAME_COUNT; index += 1) {
        if (this.closed || this.source !== source) return;
        const time = end * index / (FRAME_COUNT - 1);
        if (Math.abs(this.player.currentTime - time) > 0.001) {
          const seeked = videoReady(this.player, 'seeked', signal);
          this.player.currentTime = time;
          await seeked;
        }
        while (this.work) await this.work;
        if (this.closed || this.source !== source) return;
        this.work = this.capture(source, time).finally(() => { this.work = null; });
        await this.work;
      }
      this.finishClip();
    } catch {
      if (this.clipUrl === url && !this.closed) {
        this.releaseClip();
        this.status('The saved sign clip could not be processed. Try a short MP4 video.');
      }
    }
  }

  releaseClip() {
    if (!this.clipUrl) return;
    this.clipAbort?.abort();
    this.player.pause();
    this.player.removeAttribute('src');
    this.player.load();
    this.player.hidden = true;
    URL.revokeObjectURL(this.clipUrl);
    this.clipUrl = null;
    this.setSource('camera', this.cameraActive ? this.camera : null);
  }

  tick() {
    const source = this.source;
    if (this.closed || this.work || source?.kind !== 'camera' || source.video.ended || source.video.paused || source.video.readyState < 2) return;
    const mediaTime = source.video.currentTime;
    if (mediaTime === source.lastTime) return;
    source.lastTime = mediaTime;
    this.work = this.capture(source, mediaTime).catch(() => {
      if (!this.closed && this.source === source) {
        this.releaseClip();
        this.setSource(null, null);
        this.cameraActive = false;
        this.status('The hand tracker stopped. Re-enable Inclusive Mode to retry.');
      }
    }).finally(() => { this.work = null; });
  }

  async capture(source, mediaTime) {
    const started = performance.now();
    const capturedAt = performance.timeOrigin + started;
    const width = source.video.videoWidth;
    const height = source.video.videoHeight;
    if (!width || !height) return;
    if (this.trackingSource !== source) {
      this.tracker.reset();
      this.trackingSource = source;
    }
    const scale = Math.min(1, 480 / Math.max(width, height));
    const w = Math.round(width * scale);
    const h = Math.round(height * scale);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.context.drawImage(source.video, 0, 0, w, h);
    this.points = null;
    await this.tracker.send({ image: this.canvas });
    if (this.closed || this.source !== source || !this.points) return;
    const at = source.kind === 'clip' ? mediaTime * 1000 : started;
    const frame = { at, capturedAt, points: this.points, trackingMs: performance.now() - started };
    this.frames.push(frame);
    const window = source.kind === 'camera' ? WINDOW_MS : 12000;
    while (this.frames.length > 1 && this.frames[1].at < at - window) this.frames.shift();

    if (source.kind !== 'camera') return;
    if (hasHand(frame.points)) this.lastHandAt = at;
    else if (at - this.lastHandAt > 600) {
      this.candidate = null;
      this.lastWord = '';
      this.neutralStreak = 0;
      this.status('Show your hands and perform one sign.');
      return;
    }
    if (this.frames.length < 10 || at - this.frames[0].at < 1950 || at - source.lastPrediction < PREDICT_INTERVAL) return;
    source.lastPrediction = at;
    const outcome = this.predict();
    if (!outcome.confident) {
      this.candidate = null;
      this.neutralStreak += 1;
      // After a brief neutral pause (~560ms), allow repeating the same sign or next consecutive gesture cleanly
      if (this.neutralStreak >= 2) {
        this.lastWord = '';
      }
      this.status(
        outcome.uncertain
          ? `Low confidence (${Math.round(outcome.score * 100)}%) — hold sign steady and repeat clearly.`
          : 'Watching for a clear sign…',
        this.sampleInfo,
      );
      return;
    }
    this.neutralStreak = 0;
    const result = outcome.result;
    const repeatedAfterCooldown = this.lastWord === result.word && (at - this.lastEmitAt) >= 2600;
    if (this.candidate === result.word && (this.lastWord !== result.word || repeatedAfterCooldown)) {
      this.lastWord = result.word;
      this.lastEmitAt = at;
      this.emit(result, 'camera', frame.capturedAt);
    }
    this.candidate = result.word;
  }

  predict() {
    const detected = this.frames.filter(frame => hasHand(frame.points)).length;
    this.sampleInfo = { frames: this.frames.length, handFrames: detected };
    if (detected < 4) return { confident: false, uncertain: false, score: 0 };
    const started = performance.now();
    const result = this.model.classify(this.frames);
    Object.assign(this.sampleInfo, { word: result.word, score: result.score, margin: result.margin });
    if (result.score >= MIN_SCORE && result.margin >= MIN_MARGIN) {
      return { confident: true, uncertain: false, score: result.score, result: { ...result, inferenceMs: performance.now() - started } };
    }
    return {
      confident: false,
      uncertain: result.score >= 0.3,
      score: result.score,
    };
  }

  emit(result, kind, originAt) {
    const last = this.frames.at(-1);
    this.publish(result.word, {
      kind, originAt, frameAt: last.capturedAt, trackingMs: last.trackingMs,
      inferenceMs: result.inferenceMs, windowMs: last.at - this.frames[0].at,
      analysisMs: epochNow() - this.frames[0].capturedAt,
      score: result.score,
      margin: result.margin,
    });
    const label = result.word[0].toUpperCase() + result.word.slice(1);
    this.status(`Recognized ${label} · ${Math.round(result.score * 100)}%`, this.sampleInfo);
  }

  finishClip() {
    const outcome = this.predict();
    if (outcome.confident) this.emit(outcome.result, 'clip', this.frames.at(-1).capturedAt);
    else this.status('Unable to interpret sign clearly. Use a well-lit clip with one trained sign.', this.sampleInfo);
    this.releaseClip();
  }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    this.releaseClip();
    Promise.allSettled([this.ready, this.work]).then(() => this.tracker?.close()).catch(() => {});
  }
}
