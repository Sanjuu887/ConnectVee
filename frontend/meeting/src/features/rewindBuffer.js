const WINDOW_SECONDS = 30;

export function verifyRewindSeek(video, target, { signal, timeout = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    let timer;
    let frame;
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (frame !== undefined) video.cancelVideoFrameCallback?.(frame);
      video.removeEventListener("seeked", check);
      video.removeEventListener("loadeddata", check);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(video.currentTime);
    };
    const abort = () => finish(new DOMException("Seek cancelled", "AbortError"));
    const check = () => {
      if (video.seeking || video.readyState < 2) return;
      if (Math.abs(video.currentTime - target) > 0.1) {
        finish(new Error("The browser landed at a different playback position."));
      } else {
        finish();
      }
    };
    if (signal?.aborted) return abort();
    video.pause();
    video.addEventListener("seeked", check);
    video.addEventListener("loadeddata", check);
    signal?.addEventListener("abort", abort, { once: true });
    timer = setTimeout(() => finish(new Error("The recording did not decode at that position.")), timeout);
    try {
      video.currentTime = target;
      if (video.requestVideoFrameCallback) {
        frame = video.requestVideoFrameCallback(() => check());
      }
      queueMicrotask(check);
    } catch (error) {
      finish(error);
    }
  });
}

export function verifyRewindPlayback(video, target, { signal, timeout = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    let frame;
    let settled = false;
    const timer = setTimeout(() => finish(new Error("Playback did not resume at the requested time.")), timeout);
    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (frame !== undefined) video.cancelVideoFrameCallback?.(frame);
      signal?.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve();
    }
    function abort() {
      finish(new DOMException("Playback cancelled", "AbortError"));
    }
    const check = (mediaTime) => {
      if (settled) return;
      if (Math.abs(mediaTime - target) > 1.0 || Math.abs(video.currentTime - target) > 1.0) {
        video.pause();
        finish(new Error("Playback skipped the requested position."));
      } else finish();
    };
    if (signal?.aborted) return abort();
    signal?.addEventListener("abort", abort, { once: true });
    if (video.requestVideoFrameCallback) {
      frame = video.requestVideoFrameCallback((_now, metadata) => check(metadata.mediaTime));
    }
    video.play().then(() => {
      if (frame === undefined) check(video.currentTime);
    }, finish);
  });
}

export function bufferedSeekTime(ranges, requested) {
  let closest = null;
  for (let index = 0; index < ranges.length; index++) {
    const start = ranges.start(index);
    const end = ranges.end(index);
    // Avoid landing exactly on an exclusive range boundary.
    const pad = Math.min(0.01, (end - start) / 2);
    const candidate = Math.max(start + pad, Math.min(requested, end - pad));
    if (closest === null || Math.abs(candidate - requested) < Math.abs(closest - requested)) {
      closest = candidate;
    }
  }
  return closest;
}

export function rewindMimeType(stream) {
  const audio = stream.getAudioTracks().length > 0;
  return [
    audio ? "video/mp4;codecs=avc1.42001E,mp4a.40.2" : "video/mp4;codecs=avc1.42001E",
    audio ? "video/webm;codecs=vp8,opus" : "video/webm;codecs=vp8",
  ].find((type) => globalThis.MediaSource?.isTypeSupported(type) &&
    globalThis.MediaRecorder?.isTypeSupported(type));
}

// Append a single multiplexed stream so that decoding and seeking use the
// recorder's shared audio/video clock, including across timeslice boundaries.
export function attachRewindBuffer(video, stream, hostRecorder, chunksRef, onTimeline, onError) {
  const mimeType = hostRecorder?.mimeType || rewindMimeType(stream);
  if (!globalThis.MediaSource?.isTypeSupported(mimeType) ||
      (!hostRecorder && !globalThis.MediaRecorder?.isTypeSupported(mimeType))) {
    onError("Synchronized rewind is unavailable in this browser.");
    return;
  }

  const source = new MediaSource();
  const url = URL.createObjectURL(source);
  const recorder = hostRecorder || new MediaRecorder(stream, { mimeType, videoKeyFrameIntervalDuration: 1000 });
  const pending = hostRecorder ? [...chunksRef.current] : [];
  let buffer;
  let closed = false;
  let reading = false;
  video.src = url;

  const fail = () => {
    cleanup();
    onError("The rewind buffer could not continue.");
  };

  async function flush() {
    if (closed || !buffer || buffer.updating || reading) return;
    try {
      if (buffer.buffered.length) {
        const start = buffer.buffered.start(0);
        const end = buffer.buffered.end(buffer.buffered.length - 1);
        const cutoff = end - WINDOW_SECONDS;
        if (cutoff - start >= 1) {
          if (!video.paused && video.currentTime < cutoff) video.currentTime = cutoff + 0.1;
          buffer.remove(0, cutoff);
          return;
        }
        onTimeline({ start, end });
      }
      const chunk = pending.shift();
      if (!chunk) return;
      reading = true;
      const bytes = await chunk.arrayBuffer();
      if (!closed) buffer.appendBuffer(bytes);
    } catch {
      if (!closed) fail();
    } finally {
      reading = false;
    }
  }

  function onChunk({ data }) {
    if (closed || !data.size) return;
    pending.push(data);
    if (pending.length > 80) fail();
    else void flush();
  }

  function onOpen() {
    try {
      buffer = source.addSourceBuffer(mimeType);
      buffer.addEventListener("updateend", flush);
      buffer.addEventListener("error", fail);
      void flush();
    } catch {
      fail();
    }
  }

  function cleanup() {
    if (closed) return;
    closed = true;
    pending.length = 0;
    recorder.removeEventListener("dataavailable", onChunk);
    recorder.removeEventListener("error", fail);
    source.removeEventListener("sourceopen", onOpen);
    buffer?.removeEventListener("updateend", flush);
    buffer?.removeEventListener("error", fail);
    if (!hostRecorder && recorder.state !== "inactive") recorder.stop();
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }

  recorder.addEventListener("dataavailable", onChunk);
  recorder.addEventListener("error", fail);
  source.addEventListener("sourceopen", onOpen);
  try {
    if (!hostRecorder) recorder.start(500);
  } catch {
    fail();
  }
  return cleanup;
}
