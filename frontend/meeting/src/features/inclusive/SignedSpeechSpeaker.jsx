import { useEffect, useRef } from "react";
import { AI_BACKEND_URL } from "../../config/networkConfig";

/**
 * Plays remote Sign-to-Speech captions aloud for all room participants
 * (Normal and Inclusive modes alike) using a non-interrupting FIFO speech queue,
 * automatic recovery from hung browser speech engines, server TTS fallback,
 * and temporary mic/STT suppression to prevent acoustic loopback.
 */
export default function SignedSpeechSpeaker({
  caption,
  peerId,
  userId,
  muted = false,
  onPlayback,
  canReadSign,
  onStatusChange,
}) {
  const synthAvailable = Boolean(
    typeof window !== "undefined" &&
      window.speechSynthesis &&
      window.SpeechSynthesisUtterance,
  );
  const stateRef = useRef(null);
  const seenRef = useRef(caption?.id ?? null);
  const mutedRef = useRef(muted);
  const callbacksRef = useRef({ onPlayback, canReadSign, onStatusChange });
  useEffect(() => {
    mutedRef.current = muted;
    callbacksRef.current = { onPlayback, canReadSign, onStatusChange };
  }, [muted, onPlayback, canReadSign, onStatusChange]);

  useEffect(() => {
    if (synthAvailable) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        /* ignore */
      }
    }
    const state = {
      queue: [],
      seenIds: new Set(),
      current: null,
      audio: null,
      timer: null,
      active: false,
      synthBusySince: 0,
      preferServerTts: false,
    };
    stateRef.current = state;

    return () => {
      stateRef.current = null;
      clearTimeout(state.timer);
      if (state.audio) {
        state.audio.pause();
        state.audio.src = "";
        state.audio = null;
      }
      if (state.current && synthAvailable) {
        state.current.onend = null;
        state.current.onerror = null;
        try {
          window.speechSynthesis.cancel();
        } catch {
          /* ignore */
        }
      }
      callbacksRef.current.onPlayback?.(false);
    };
  }, [synthAvailable]);

  useEffect(() => {
    const state = stateRef.current;
    if (!state || !caption || !caption.text) return;
    const captionKey = caption.id || `${caption.sender}:${caption.text}`;
    if (seenRef.current === captionKey || state.seenIds.has(captionKey)) return;
    seenRef.current = captionKey;
    state.seenIds.add(captionKey);
    if (state.seenIds.size > 40) {
      const oldest = state.seenIds.values().next().value;
      state.seenIds.delete(oldest);
    }

    // Never speak the signer's own caption back to the signer
    if (caption.sender === userId || caption.sender === peerId) {
      callbacksRef.current.onStatusChange?.(`Delivered sign speech to room: "${caption.text}"`);
      return;
    }

    if (mutedRef.current) {
      callbacksRef.current.onStatusChange?.("Signed audio muted locally");
      return;
    }

    state.queue.push({ text: String(caption.text).trim(), expires: Date.now() + 25000 });
    if (state.queue.length > 8) state.queue.shift();

    const pickVoice = (voices) =>
      voices.find((v) => v.localService && /^en(-|$)/i.test(v.lang)) ||
      voices.find((v) => /^en(-|$)/i.test(v.lang)) ||
      voices[0] ||
      null;

    function scheduleDrain(delayMs) {
      if (stateRef.current !== state) return;
      clearTimeout(state.timer);
      state.timer = setTimeout(() => {
        state.timer = null;
        void drainQueue();
      }, delayMs);
    }

    async function speakWithServerTts(entry) {
      if (stateRef.current !== state) return;
      state.active = true;
      callbacksRef.current.onPlayback?.(true);
      callbacksRef.current.onStatusChange?.(`Speaking signed caption: "${entry.text}"`);
      try {
        const resp = await fetch(`${AI_BACKEND_URL}/api/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: entry.text, language: "en-US" }),
          signal: AbortSignal.timeout(8000),
        });
        if (!resp.ok) throw new Error("TTS unavailable");
        const data = await resp.json();
        if (!data?.audio) throw new Error("No server TTS audio");
        const mime = data.mime || "audio/mpeg";
        const audio = new Audio(`data:${mime};base64,${data.audio}`);
        state.audio = audio;

        await new Promise((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            clearTimeout(safety);
            audio.onended = null;
            audio.onerror = null;
            if (state.audio === audio) state.audio = null;
            resolve();
          };
          const safety = setTimeout(finish, 9000);
          audio.onended = finish;
          audio.onerror = finish;
          audio.play().catch(finish);
        });

        callbacksRef.current.onStatusChange?.("Audible speech ready for room");
      } catch {
        state.audio = null;
        callbacksRef.current.onStatusChange?.(`Signed caption displayed: "${entry.text}"`);
      } finally {
        state.active = false;
        if (stateRef.current === state) {
          if (state.queue.length > 0) scheduleDrain(150);
          else callbacksRef.current.onPlayback?.(false);
        }
      }
    }

    async function drainQueue() {
      if (stateRef.current !== state || state.active) return;

      while (state.queue.length > 0 && state.queue[0].expires <= Date.now()) {
        state.queue.shift();
      }
      const entry = state.queue.shift();
      if (!entry) {
        callbacksRef.current.onPlayback?.(false);
        return;
      }

      if (mutedRef.current) {
        state.queue.length = 0;
        callbacksRef.current.onPlayback?.(false);
        callbacksRef.current.onStatusChange?.("Signed audio muted locally");
        return;
      }

      if (callbacksRef.current.canReadSign && !callbacksRef.current.canReadSign()) {
        state.queue.unshift(entry);
        scheduleDrain(300);
        return;
      }

      if (synthAvailable && !state.preferServerTts) {
        const synth = window.speechSynthesis;
        if (synth.speaking || synth.pending) {
          if (!state.synthBusySince) state.synthBusySince = Date.now();
          if (Date.now() - state.synthBusySince < 7500) {
            state.queue.unshift(entry);
            scheduleDrain(250);
            return;
          }
          // Recover from stuck Chromium speechSynthesis daemon
          try {
            synth.cancel();
          } catch {
            /* ignore */
          }
          state.synthBusySince = 0;
        }
        state.synthBusySince = 0;

        let started = false;
        let finished = false;
        const voices = synth.getVoices();
        const utterance = new window.SpeechSynthesisUtterance(entry.text);
        const voice = pickVoice(voices);
        if (voice) utterance.voice = voice;
        utterance.lang = voice?.lang || "en-US";
        utterance.rate = 1;

        state.active = true;
        state.current = utterance;
        callbacksRef.current.onPlayback?.(true);
        callbacksRef.current.onStatusChange?.(`Speaking signed caption: "${entry.text}"`);

        const completeUtterance = (msg, fallbackToServer = false) => {
          if (finished || stateRef.current !== state) return;
          finished = true;
          clearTimeout(watchdog);
          clearTimeout(startGuard);
          utterance.onstart = null;
          utterance.onend = null;
          utterance.onerror = null;
          if (state.current === utterance) state.current = null;
          state.active = false;

          if (fallbackToServer) {
            state.preferServerTts = true;
            void speakWithServerTts(entry);
            return;
          }

          callbacksRef.current.onStatusChange?.(msg);
          if (state.queue.length > 0) scheduleDrain(160);
          else callbacksRef.current.onPlayback?.(false);
        };

        utterance.onstart = () => {
          started = true;
          clearTimeout(startGuard);
        };
        utterance.onend = () => completeUtterance("Audible speech ready for room");
        utterance.onerror = (event) => {
          const errCode = event?.error || "";
          if (["not-allowed", "synthesis-failed", "audio-busy"].includes(errCode)) {
            completeUtterance("Switching to server voice fallback", true);
          } else {
            completeUtterance("Audible speech ready for room");
          }
        };

        // Guard against Chromium silently dropping onstart/onend
        const startGuard = setTimeout(() => {
          if (!started && !finished) {
            try {
              synth.cancel();
            } catch {
              /* ignore */
            }
            completeUtterance("Switching to server voice fallback", true);
          }
        }, 1600);

        const watchdog = setTimeout(() => {
          try {
            synth.cancel();
          } catch {
            /* ignore */
          }
          completeUtterance("Audible speech ready for room");
        }, 7000);

        try {
          synth.speak(utterance);
          return;
        } catch {
          clearTimeout(startGuard);
          clearTimeout(watchdog);
          state.current = null;
          state.active = false;
          state.preferServerTts = true;
        }
      }

      await speakWithServerTts(entry);
    }

    if (!state.active && !state.timer) {
      void drainQueue();
    }
  }, [caption, peerId, userId, synthAvailable]);

  return null;
}
