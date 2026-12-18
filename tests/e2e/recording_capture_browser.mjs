import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import puppeteer from "puppeteer-core";
import { writeFile } from "node:fs/promises";

const frontend = new URL("../../frontend/meeting/", import.meta.url);
const requireFrontend = createRequire(new URL("package.json", frontend));
const { createServer } = await import(pathToFileURL(requireFrontend.resolve("vite")).href);
const fixtureId = "virtual:recording-capture-test";
const server = await createServer({
  root: fileURLToPath(frontend),
  server: { host: "127.0.0.1", port: Number(process.env.CONNECTVEE_FIXTURE_PORT || 15174) },
  optimizeDeps: { noDiscovery: true, include: ["react", "react-dom/client"] },
  plugins: [{
    name: "recording-capture-fixture",
    resolveId(id) {
      if (id === fixtureId) return "\0" + id;
    },
    load(id) {
      if (id !== "\0" + fixtureId) return;
      return `
        import React, { useLayoutEffect, useRef } from "react";
        import { createRoot } from "react-dom/client";
        import useCanvasCapture from "/src/hooks/useCanvasCapture.js";
        import { attachRewindBuffer, bufferedSeekTime, verifyRewindSeek, verifyRewindPlayback } from "/src/features/rewindBuffer.js";
        import { createMeetingAudioMix } from "/src/features/meetingAudioMix.js";
        window.addEventListener("unhandledrejection", (event) => {
          window.captureResult = { error: String(event.reason), progress: window.captureProgress };
        });

        function Fixture() {
          const container = useRef(null);
          const { startCapture, stopCapture } = useCanvasCapture(container);
          useLayoutEffect(() => {
            const live = document.getElementById("live");
            const replay = document.getElementById("replay");
            live.getContext("2d").fillStyle = "#ff0000";
            live.getContext("2d").fillRect(0, 0, 40, 40);
            replay.getContext("2d").fillStyle = "#00ff00";
            replay.getContext("2d").fillRect(0, 0, 40, 40);
            const stream = startCapture();
            const rawTimes = [];
            let reader, probeTrack;
            if (${JSON.stringify(process.argv.includes("--track-probe"))} && window.MediaStreamTrackProcessor) {
              probeTrack = stream.getVideoTracks()[0].clone();
              reader = new MediaStreamTrackProcessor({ track: probeTrack }).readable.getReader();
              void (async () => {
                try {
                  for (;;) {
                    const {done, value} = await reader.read();
                    if (done) break;
                    rawTimes.push(value.timestamp / 1e6);
                    value.close();
                  }
                } catch {}
              })();
            }
            let bright = false;
            const animate = setInterval(() => {
              const ctx = live.getContext("2d");
              bright = !bright;
              ctx.fillStyle = bright ? "#ffffff" : "#000000";
              ctx.fillRect(28, 28, 12, 12);
            }, 33);
            const output = document.querySelector('canvas[style*="9999"]');
            const context = output.getContext("2d");
            const livePixel = Array.from(context.getImageData(10, 10, 1, 1).data);
            const replayPixel = Array.from(context.getImageData(${JSON.stringify(process.argv.includes("--large-frame") ? 400 : 50)}, 10, 1, 1).data);
            const audio = new AudioContext();
            const destination = audio.createMediaStreamDestination();
            const tone = audio.createOscillator();
            tone.frequency.value = 440;
            tone.connect(destination);
            tone.start();
            const remote = [660, 1100].map((frequency) => {
              const output = audio.createMediaStreamDestination();
              const oscillator = audio.createOscillator();
              oscillator.frequency.value = frequency;
              oscillator.connect(output);
              oscillator.start();
              return output.stream;
            });
            const mix = createMeetingAudioMix();
            mix.update([destination.stream, remote[0], remote[0]]);
            if (${JSON.stringify(process.argv.includes("--motion-hint"))}) stream.getVideoTracks()[0].contentHint = "motion";
            if (!${JSON.stringify(process.argv.includes("--video-only"))}) stream.addTrack(mix.track);
            const recorder = new MediaRecorder(stream, { mimeType: ${JSON.stringify(process.argv.includes("--vp9") ? "video/webm;codecs=vp9,opus" : process.argv.includes("--av1") ? "video/webm;codecs=av01,opus" : process.argv.includes("--video-only") ? "video/mp4;codecs=avc1.42001E" : process.argv.includes("--webm") ? "video/webm;codecs=vp8,opus" : "video/mp4;codecs=avc1.42001E,mp4a.40.2")}, ...( ${JSON.stringify(!process.argv.includes("--default-keyframes"))} ? { videoKeyFrameIntervalDuration: 1000 } : {}) });
            const video = document.createElement("video");
            document.body.appendChild(video);
            const analyser = audio.createAnalyser();
            // The default 0.8 smoothing retains spectrum from previous seeks.
            // Measure the current decoded audio window, not a previous phase.
            analyser.smoothingTimeConstant = 0;
            audio.createMediaElementSource(video).connect(analyser);
            const silence = audio.createGain();
            silence.gain.value = 0;
            analyser.connect(silence).connect(audio.destination);
            const frame = document.createElement("canvas").getContext("2d");
            const spectrum = new Float32Array(analyser.frequencyBinCount);
            let recordedBytes = 0;
            const recorded = [];
            recorder.addEventListener("dataavailable", (event) => {
              recordedBytes += event.data.size;
              recorded.push(event.data);
            });
            const finalFile = ${JSON.stringify(process.argv.includes("--final-file"))};
            const audioOnly = ${JSON.stringify(process.argv.includes("--audio-only"))};
            const inspect = ${JSON.stringify(Boolean(process.env.CONNECTVEE_CAPTURE_OUTPUT))};
            const transitions = [];
            let started;
            let ready = false;
            const detach = ${JSON.stringify(process.argv.includes("--record-only"))} ? () => {} : attachRewindBuffer(video, stream, recorder, { current: [] }, async ({ start, end }) => {
              window.captureProgress = { start, end, ready: video.readyState, recordedBytes, currentTime: video.currentTime };
              if (ready || transitions.length < 3 || end < transitions[2] + 1.2) return;
              ready = true;
              let savedUrl;
              if (finalFile || audioOnly || inspect) {
                const stopped = new Promise((resolve) => recorder.addEventListener("stop", resolve, { once: true }));
                recorder.stop();
                await stopped;
                detach();
                const file = new Blob(recorded, { type: recorder.mimeType });
                if (inspect) {
                  stopCapture();
                  mix.close();
                  clearInterval(animate);
                  await audio.close();
                  const gaps = rawTimes.slice(1).map((t, i) => t - rawTimes[i]);
                  await reader?.cancel();
                  probeTrack?.stop();
                  window.captureResult = { bytes: Array.from(new Uint8Array(await file.arrayBuffer())), raw: { frames: rawTimes.length, maxGap: gaps.length ? Math.max(...gaps) : null } };
                  return;
                }
                if (audioOnly) {
                  const decoded = await audio.decodeAudioData(await file.arrayBuffer());
                  const samples = decoded.getChannelData(0);
                  const phases = [0.6, ...transitions.map((time) => time + 0.55)].map((time) =>
                    [440, 660, 880, 1100].map((hz) => {
                      let real = 0, imaginary = 0;
                      const count = Math.floor(decoded.sampleRate * 0.15);
                      const start = Math.floor(time * decoded.sampleRate);
                      for (let i = 0; i < count; i++) {
                        const phase = 2 * Math.PI * hz * i / decoded.sampleRate;
                        real += samples[start + i] * Math.cos(phase);
                        imaginary += samples[start + i] * Math.sin(phase);
                      }
                      return Math.hypot(real, imaginary) / count > 0.015;
                    }));
                  clearInterval(animate);
                  stopCapture();
                  mix.close();
                  await audio.close();
                  window.captureResult = { phases };
                  return;
                }
                savedUrl = URL.createObjectURL(file);
                const loaded = new Promise((resolve) => video.addEventListener("loadedmetadata", resolve, { once: true }));
                video.src = savedUrl;
                await loaded;
              }
              async function sample(time) {
                window.captureProgress.target = time;
                const target = finalFile ? time : bufferedSeekTime(video.buffered, time);
                const ranges = Array.from({ length: video.buffered.length }, (_, i) =>
                  [video.buffered.start(i), video.buffered.end(i)]);
                const landed = await verifyRewindSeek(video, target);
                await verifyRewindPlayback(video, landed);
                const deadline = performance.now() + 1500;
                while (video.currentTime < target + 0.12 && performance.now() < deadline) {
                  await new Promise((resolve) => setTimeout(resolve, 25));
                }
                if (video.currentTime < target + 0.12) throw new Error("Decoder did not advance after seek");
                if (video.currentTime > target + 0.45) throw new Error("Decoder skipped requested audio at " + target + " to " + video.currentTime + " (seeked at " + landed + ")");
                analyser.getFloatFrequencyData(spectrum);
                const hasTone = (hz) => {
                  const bin = Math.round(hz * analyser.fftSize / audio.sampleRate);
                  return Math.max(...spectrum.slice(bin - 1, bin + 2)) > -55;
                };
                frame.drawImage(video, 0, 0);
                const pixel = [...frame.getImageData(10, 10, 1, 1).data];
                video.pause();
                return { target, ranges, time: video.currentTime, tones: [440, 660, 880, 1100].map(hasTone), pixel };
              }
              const early = await sample(start + 0.6);
              const middle = await sample(transitions[0] + 0.55);
              const late = await sample(transitions[1] + 0.55);
              const restored = await sample(transitions[2] + 0.55);
              if (recorder.state !== "inactive") recorder.stop();
              clearInterval(animate);
              detach();
              if (savedUrl) {
                video.removeAttribute("src");
                video.load();
                URL.revokeObjectURL(savedUrl);
              }
              stopCapture();
              stream.getAudioTracks().forEach((track) => track.stop());
              mix.close();
              await audio.close();
              window.captureResult = {
                livePixel, replayPixel, recordedBytes, early, middle, late, restored,
                tracksEnded: stream.getTracks().every((track) => track.readyState === "ended"),
                replayReleased: !video.getAttribute("src") && video.paused,
              };
            }, (error) => { window.captureResult = { error }; });
            void Promise.all([audio.resume(), mix.resume()]).then(() => {
            started = performance.now();
            recorder.start(500);
            setTimeout(() => {
              transitions.push((performance.now() - started) / 1000);
              live.getContext("2d").fillStyle = "#0000ff";
              live.getContext("2d").fillRect(0, 0, 40, 40);
              tone.frequency.value = 880;
              mix.update([destination.stream, ...remote]);
            }, 2100);
            setTimeout(() => {
              transitions.push((performance.now() - started) / 1000);
              remote[0].getAudioTracks()[0].enabled = false;
            }, 4000);
            setTimeout(() => {
              transitions.push((performance.now() - started) / 1000);
              remote[0].getAudioTracks()[0].enabled = true;
              mix.update([destination.stream, remote[0]]);
            }, 5800);
            if (${JSON.stringify(process.argv.includes("--record-only"))}) setTimeout(async () => {
              const stopped = new Promise(resolve => recorder.addEventListener("stop", resolve, {once:true}));
              recorder.stop();
              await stopped;
              const file = new Blob(recorded, { type: recorder.mimeType });
              stopCapture();
              mix.close();
              clearInterval(animate);
              await audio.close();
              await reader?.cancel();
              probeTrack?.stop();
              const gaps = rawTimes.slice(1).map((t, i) => t - rawTimes[i]);
              window.captureResult = { bytes: Array.from(new Uint8Array(await file.arrayBuffer())), raw: { frames: rawTimes.length, maxGap: gaps.length ? Math.max(...gaps) : null } };
            }, 7300);
            });
          }, []);
          return React.createElement("div", { ref: container, style: { display: "flex", width: ${JSON.stringify(process.argv.includes("--large-frame") ? 640 : 80)} } },
            React.createElement("canvas", { id: "live", width: 40, height: 40, style: ${JSON.stringify(process.argv.includes("--large-frame") ? {width:320,height:360} : {})} }),
            React.createElement("div", { "data-exclude-meeting-capture": true },
              React.createElement("canvas", { id: "replay", width: 40, height: 40, style: ${JSON.stringify(process.argv.includes("--large-frame") ? {width:320,height:360} : {})} }))
          );
        }
        createRoot(document.getElementById("fixture")).render(React.createElement(Fixture));
      `;
    },
    configureServer(vite) {
      vite.middlewares.use("/__recording-capture-test", (_request, response) => {
        response.setHeader("Content-Type", "text/html");
        response.end(`<div id="fixture"></div><script type="module" src="/@id/${fixtureId}"></script>`);
      });
    },
  }],
});

let browser;
try {
  await server.listen();
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH ||
      "C:/Program Files/Google/Chrome/Application/chrome.exe",
    headless: true,
    args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", ...(process.argv.includes("--software-encode") ? ["--disable-gpu", "--disable-accelerated-video-encode"] : [])],
  });
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error.message));
  await page.goto(new URL("/__recording-capture-test", server.resolvedUrls.local[0]).href);
  await page.waitForFunction(() => window.captureResult, { timeout: 28000 }).catch(async (error) => {
    console.error("Capture progress", await page.evaluate(() => window.captureProgress));
    throw error;
  });
  const result = await page.evaluate(() => window.captureResult);
  if (process.env.CONNECTVEE_CAPTURE_OUTPUT) {
    await writeFile(process.env.CONNECTVEE_CAPTURE_OUTPUT, Uint8Array.from(result.bytes));
    console.log("Generated fixture recording saved for timestamp inspection", result.raw);
  } else if (process.argv.includes("--audio-only")) {
    const expected = [[true, true, false, false], [false, true, true, true],
      [false, false, true, true], [false, true, true, false]];
    if (JSON.stringify(result.phases) !== JSON.stringify(expected)) {
      throw new Error("Unexpected recorded audio phases " + JSON.stringify(result));
    }
    console.log("PASS final recording contains the expected mix before and after join, mute, unmute and leave");
  } else if (result.error || result.livePixel.join() !== "255,0,0,255" ||
      result.replayPixel.join() !== "13,13,13,255" ||
      result.recordedBytes <= 0 || !result.tracksEnded || !result.replayReleased ||
      result.early.tones.join() !== "true,true,false,false" || result.early.pixel[0] < 200 ||
      result.middle.tones.join() !== "false,true,true,true" || result.middle.pixel[2] < 200 ||
      result.late.tones.join() !== "false,false,true,true" || result.late.pixel[2] < 200 ||
      result.restored.tones.join() !== "false,true,true,false") {
    throw new Error("Unexpected recording capture result " + JSON.stringify(result));
  } else {
    console.log("PASS Chrome synchronized tone/color after seeking, replay exclusion and capture/decoder cleanup");
  }
} finally {
  await browser?.close();
  await server.close();
}
