// Adapted from the donor's PCM capture path. Capture only the existing
// meeting microphone, never the mixed meeting/remote audio.
export function encodeWav16k(chunks, sampleRate) {
  const samples = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) { samples.set(chunk, offset); offset += chunk.length; }
  const count = Math.floor(samples.length * 16000 / sampleRate);
  const bytes = new ArrayBuffer(44 + count * 2);
  const view = new DataView(bytes);
  const text = (at, value) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true); text(8, "WAVE");
  text(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
  view.setUint16(22, 1, true); view.setUint32(24, 16000, true); view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data");
  view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    const first = Math.floor(i * sampleRate / 16000);
    const end = Math.min(samples.length, Math.max(first + 1, Math.floor((i + 1) * sampleRate / 16000)));
    let total = 0;
    for (let j = first; j < end; j++) total += samples[j];
    const value = Math.max(-1, Math.min(1, total / (end - first)));
    view.setInt16(44 + i * 2, value * (value < 0 ? 32768 : 32767), true);
  }
  return bytes;
}

export function startWavSpeechFallback(track, { suppressed, request, onText, onStatus, onVoice }) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context || !track || track.readyState !== "live") throw new Error("Microphone unavailable");
  const ctx = new Context();
  const source = ctx.createMediaStreamSource(new MediaStream([track]));
  // Same silent-processing principle as the donor; no audible local monitor.
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const silence = ctx.createGain();
  silence.gain.value = 0;
  source.connect(processor); processor.connect(silence); silence.connect(ctx.destination);
  let stopped = false, inflight = null, backoffUntil = 0;
  let preRoll = [], utterance = [], active = false, samples = 0, quiet = 0, voicedSamples = 0;
  const allowed = () => !stopped && !suppressed() && track.enabled && track.readyState === "live";
  function reset() {
    preRoll = []; utterance = []; samples = 0; quiet = 0; voicedSamples = 0;
    if (active) onVoice(false);
    active = false;
  }
  function cancel() {
    inflight?.abort();
    reset();
  }
  async function flush() {
    const chunks = utterance;
    const sufficient = voicedSamples >= ctx.sampleRate * 0.2;
    reset();
    if (!sufficient || inflight || !allowed() || Date.now() < backoffUntil) return;
    const controller = new AbortController();
    inflight = controller;
    onStatus("Transcribing microphone audio");
    try {
      const response = await request(encodeWav16k(chunks, ctx.sampleRate), controller.signal);
      if (!response.ok) {
        backoffUntil = Date.now() + 15000;
        if (allowed() && !controller.signal.aborted) onStatus("WAV speech service unavailable (" + response.status + ")");
        return;
      }
      const { text } = await response.json();
      if (allowed() && !controller.signal.aborted && typeof text === "string" && text.trim()) onText(text.trim());
      if (allowed() && !controller.signal.aborted) onStatus("Listening (WAV fallback)");
    } catch {
      if (allowed() && !controller.signal.aborted) {
        backoffUntil = Date.now() + 15000;
        onStatus("WAV speech service unavailable");
      }
    } finally {
      if (inflight === controller) inflight = null;
    }
  }
  processor.onaudioprocess = (event) => {
    if (!allowed()) { cancel(); return; }
    const frame = new Float32Array(event.inputBuffer.getChannelData(0));
    const voice = Math.sqrt(frame.reduce((sum, x) => sum + x*x, 0) / frame.length) > 0.018;
    if (!active) {
      preRoll.push(frame);
      while (preRoll.length > Math.max(1, Math.ceil(ctx.sampleRate * 0.3 / frame.length))) preRoll.shift();
      if (!voice || Date.now() < backoffUntil) return;
      active = true; onVoice(true); utterance = preRoll; preRoll = [];
      samples = utterance.reduce((n, c) => n + c.length, 0);
      voicedSamples = frame.length;
    } else {
      utterance.push(frame); samples += frame.length;
      quiet = voice ? 0 : quiet + frame.length;
      if (voice) voicedSamples += frame.length;
    }
    if (quiet >= ctx.sampleRate * 0.55 || samples >= ctx.sampleRate * 8) void flush();
  };
  void ctx.resume().then(() => { if (!stopped) onStatus("Listening (WAV fallback)"); },
    () => { if (!stopped) onStatus("Microphone fallback could not start"); });
  return { cancel, stop() {
    if (stopped) return;
    stopped = true; cancel();
    processor.onaudioprocess = null;
    source.disconnect(); processor.disconnect(); silence.disconnect();
    void ctx.close().catch(() => {});
  }};
}
