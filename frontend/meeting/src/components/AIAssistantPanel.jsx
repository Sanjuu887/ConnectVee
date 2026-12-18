// AIAssistantPanel.jsx — AI Assistant panel extracted from ConnectVee / ai_assistant_1
// Drop this into any React meeting interface and pass meetingTranscript as a prop.
// Connects to AI backend via dynamic URL from networkConfig.

import React, { useState, useRef, useEffect } from "react";
import "./AIAssistantPanel.css";
import { AI_BACKEND_URL } from "../config/networkConfig";

// Multi-language list (same as original ai_assistant_1)
const LANGUAGES = [
  { code: "en-US", label: "English", aiLang: "English" },
  { code: "hi-IN", label: "Hindi", aiLang: "Hindi" },
  { code: "te-IN", label: "Telugu", aiLang: "Telugu" },
  { code: "ta-IN", label: "Tamil", aiLang: "Tamil" },
  { code: "kn-IN", label: "Kannada", aiLang: "Kannada" },
  { code: "ml-IN", label: "Malayalam", aiLang: "Malayalam" },
  { code: "mr-IN", label: "Marathi", aiLang: "Marathi" },
  { code: "bn-IN", label: "Bengali", aiLang: "Bengali" },
  { code: "gu-IN", label: "Gujarati", aiLang: "Gujarati" },
  { code: "pa-IN", label: "Punjabi", aiLang: "Punjabi" },
  { code: "es-ES", label: "Spanish", aiLang: "Spanish" },
  { code: "fr-FR", label: "French", aiLang: "French" },
  { code: "de-DE", label: "German", aiLang: "German" },
  { code: "ja-JP", label: "Japanese", aiLang: "Japanese" },
  { code: "ko-KR", label: "Korean", aiLang: "Korean" },
  { code: "zh-CN", label: "Chinese", aiLang: "Chinese" },
  { code: "ar-SA", label: "Arabic", aiLang: "Arabic" },
  { code: "pt-BR", label: "Portuguese", aiLang: "Portuguese" },
  { code: "ru-RU", label: "Russian", aiLang: "Russian" },
];

/**
 * AIAssistantPanel
 *
 * Props:
 *  - meetingTranscript: Array<{ speaker: string, text: string, time: string }>
 *      Live transcript of the meeting (managed by the parent / MeetingUI)
 *  - onClose: () => void — called when the user clicks ✕
 *  - onMuteMic: () => void — optional, called to mute mic while AI speaks via TTS
 */
export default function AIAssistantPanel({
  meetingTranscript = [],
  onClose,
  onMuteMic,
  onShareAnswer,
  connected = true,
  open = true,
}) {
  // ── AI mode ──────────────────────────────────────────────────────────────
  const [aiMode, setAiMode] = useState("chat"); // "chat" | "speak" | "transcript"

  // ── Language ─────────────────────────────────────────────────────────────
  const [selectedLang, setSelectedLang] = useState("en-US");
  const selectedLangRef = useRef(selectedLang);
  selectedLangRef.current = selectedLang;
  const getAiLang = () =>
    LANGUAGES.find((l) => l.code === selectedLang)?.aiLang || "English";

  // ── AI Chat tab ───────────────────────────────────────────────────────────
  const [aiChatMessages, setAiChatMessages] = useState([]);
  const [aiChatInput, setAiChatInput] = useState("");
  const [aiChatLoading, setAiChatLoading] = useState(false);
  const [confirmShareIdx, setConfirmShareIdx] = useState(null);
  const [copiedMsgIdx, setCopiedMsgIdx] = useState(null);
  const aiChatEndRef = useRef(null);

  // ── AI Speak tab ──────────────────────────────────────────────────────────
  const [aiSpeakListening, setAiSpeakListening] = useState(false);
  const [aiSpeakMessages, setAiSpeakMessages] = useState([]);
  const [aiSpeakLoading, setAiSpeakLoading] = useState(false);
  const [aiSpeakPlayingId, setAiSpeakPlayingId] = useState(null);
  const [pendingAutoPlayId, setPendingAutoPlayId] = useState(null);
  const aiSpeakRecRef = useRef(null);
  const aiSpeakEndRef = useRef(null);
  const ttsResumeTimerRef = useRef(null);
  const ttsSilenceTimerRef = useRef(null);
  const ttsVoiceRetryTimerRef = useRef(null);
  const ttsAudioRef = useRef(null);
  const ttsAbortRef = useRef(null);
  const ttsSessionRef = useRef(0);
  const aiSpeakPlayingRef = useRef(null);
  const ttsAudioCtxRef = useRef(null);

  // ── Transcript tab ────────────────────────────────────────────────────────
  const [transcriptFilter, setTranscriptFilter] = useState("all");

  // ── Auto-scroll ───────────────────────────────────────────────────────────
  useEffect(() => {
    try {
      aiChatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    } catch {}
  }, [aiChatMessages]);

  useEffect(() => {
    try {
      aiSpeakEndRef.current?.scrollIntoView({ behavior: "smooth" });
    } catch {}
  }, [aiSpeakMessages]);

  // ── Helpers ───────────────────────────────────────────────────────────────

  const findSpeaker = (nameQuery) => {
    const q = nameQuery.trim().toLowerCase();
    return meetingTranscript
      .map((e) => e.speaker)
      .find((s) => s.toLowerCase().includes(q));
  };

  /** Returns an instant (no-network) reply string, or null to fall back to LLM */
  const tryInstantReply = (text) => {
    const q = text.trim();
    const qLower = q.toLowerCase();

    // Let LLM handle summary requests
    if (/^(summary|summarize|summarise)\s+/i.test(qLower)) return null;
    if (
      /^(summary|summarize|summarise|recap|overview)\s*$/i.test(qLower) ||
      /^(summary|summarize|summarise|recap|overview)\s+(of\s+)?(the\s+)?(meeting|discussion|call|session)/i.test(
        qLower,
      )
    )
      return null;

    // @Name lookup
    const atMatch = q.match(/@["']?([^"'@]+)["']?/i);
    if (atMatch) {
      const nameQuery = atMatch[1].trim();
      const speaker = findSpeaker(nameQuery);
      if (speaker) {
        const entries = meetingTranscript.filter((e) => e.speaker === speaker);
        if (entries.length === 0) return `${speaker} hasn't spoken yet.`;
        return `Here's what ${speaker} said:\n\n${entries.map((e) => `• (${e.time}) ${e.text}`).join("\n")}`;
      }
      const available = [...new Set(meetingTranscript.map((e) => e.speaker))];
      return `No speaker matching "${nameQuery}". ${available.length ? "Speakers: " + available.join(", ") : "No one has spoken yet."}`;
    }

    // Action items
    if (/action item|tasks|to.?do|follow.?up|deadlines/i.test(qLower)) {
      const kw =
        /will|need to|handle|follow up|send|submit|schedule|review|target|deadline/i;
      const actions = meetingTranscript.filter((e) => kw.test(e.text));
      if (actions.length === 0) return "No clear action items found yet.";
      return `Action Items:\n\n${actions.map((e) => `• ${e.speaker} (${e.time}): ${e.text}`).join("\n")}`;
    }

    // Greeting
    if (/^(hi|hello|hey|hlo|hii|yo|sup)\s*[!?.]*$/i.test(q)) {
      return 'Hello! I\'m your AI Assistant. I can:\n• Answer any question (like Google/ChatGPT)\n• Summarize the meeting — type "summary"\n• Show what a speaker said — type @Name\n• Summarize a speaker — type "summary @Name"\n• Get suggestions — ask "any suggestions?"\n• Find action items — type "action items"';
    }

    // Who is @Name
    const whoMatch = qLower.match(/^who\s+is\s+@?["']?([^"'@?]+)["']?\??$/i);
    if (whoMatch) {
      const nameQuery = whoMatch[1].trim();
      const speaker = findSpeaker(nameQuery);
      if (speaker) {
        const entries = meetingTranscript.filter((e) => e.speaker === speaker);
        return `${speaker} is a participant in this meeting. They made ${entries.length} contribution(s):\n\n${entries.map((e) => `• (${e.time}) ${e.text}`).join("\n")}`;
      }
      return null;
    }

    return null;
  };

  /** Builds the system prompt (and optionally replaces the user message) for the LLM */
  const buildSystemPrompt = (text) => {
    const qLower = text.trim().toLowerCase();
    const transcriptContext =
      meetingTranscript.length > 0
        ? meetingTranscript.slice(-100)
            .map((e) => `[${e.time}] ${e.speaker}: ${e.text}`)
            .join("\n").slice(-32000)
        : "(No transcript entries yet — the meeting just started)";

    // Summary for a specific person
    const summaryPersonMatch = qLower.match(
      /^(?:summary|summarize|summarise)\s+(?:of\s+)?@?["']?([^"'@]+)["']?/i,
    );
    if (summaryPersonMatch) {
      const nameQuery = summaryPersonMatch[1].trim();
      const speaker = findSpeaker(nameQuery);
      if (speaker) {
        const entries = meetingTranscript.filter((e) => e.speaker === speaker);
        const speakerLines = entries
          .map((e) => `[${e.time}] ${e.text}`)
          .join("\n");
        return {
          system: `You are an AI meeting assistant. Below are the exact transcript entries from "${speaker}" in the current meeting. Base your answer ONLY on these entries.\n\n${speaker}'s entries:\n${speakerLines}`,
          userMessage: `Summarize what ${speaker} discussed. Write 3-5 sentences covering key points, decisions, and action items as a paragraph.`,
        };
      }
    }

    // Overall meeting summary
    if (/^(summary|summarize|summarise|recap|overview)/i.test(qLower)) {
      return {
        system: `You are an AI meeting assistant. Below is the complete transcript. Base your answer ONLY on this data.\n\nMeeting Transcript:\n${transcriptContext}`,
        userMessage: `Give an overall summary of this meeting. Cover: 1) Main topics, 2) Key decisions, 3) Action items per person. Write a professional paragraph summary.`,
      };
    }

    // Suggestions
    if (
      /suggest|solution|advice|recommend|how to fix|how to solve|what should|how can we|any idea|opinion/i.test(
        qLower,
      )
    ) {
      return {
        system: `You are an AI Assistant in a meeting platform. You have the meeting transcript. Provide thoughtful suggestions related to topics discussed. For general questions, use your knowledge.\n\nMeeting Transcript:\n${transcriptContext}`,
        userMessage: null,
      };
    }

    // General
    return {
      system: `You are a smart AI Assistant in a meeting platform. Answer ANY question — general knowledge, science, coding, etc. You also have the meeting transcript. If the user asks about the meeting, answer from transcript only. For general questions, use your full knowledge. Be concise.\n\nMeeting Transcript:\n${transcriptContext}`,
      userMessage: null,
    };
  };

  // ── AI Chat — send message (streaming SSE) ────────────────────────────────
  const chatAbortRef = useRef(null);
  const speakAbortRef = useRef(null);
  const stopAiSpeakTTS = () => {
    ttsSessionRef.current += 1;
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;

    if (ttsResumeTimerRef.current) {
      clearInterval(ttsResumeTimerRef.current);
      ttsResumeTimerRef.current = null;
    }
    if (ttsSilenceTimerRef.current) {
      clearTimeout(ttsSilenceTimerRef.current);
      ttsSilenceTimerRef.current = null;
    }
    if (ttsVoiceRetryTimerRef.current) {
      clearTimeout(ttsVoiceRetryTimerRef.current);
      ttsVoiceRetryTimerRef.current = null;
    }

    const activeAudio = ttsAudioRef.current;
    if (activeAudio) {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      try {
        activeAudio.pause();
        activeAudio.currentTime = 0;
      } catch { /* ignore */ }
      ttsAudioRef.current = null;
    }

    if (typeof window !== "undefined" && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch { /* ignore */ }
    }

    aiSpeakPlayingRef.current = null;
    setAiSpeakPlayingId(null);
    setPendingAutoPlayId(null);
  };

  useEffect(() => {
    if (!open) {
      chatAbortRef.current?.abort();
      speakAbortRef.current?.abort();
      stopAiSpeakTTS();
    }
  }, [open]);

  useEffect(() => () => {
    chatAbortRef.current?.abort();
    speakAbortRef.current?.abort();
    const recognition = aiSpeakRecRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.abort();
    }
    stopAiSpeakTTS();
    void ttsAudioCtxRef.current?.close().catch(() => {});
  }, []);

  const sendAiChatMessage = async (overrideText) => {
    const text = (typeof overrideText === "string" ? overrideText : aiChatInput).trim();
    if (!text || aiChatLoading) return;
    if (typeof overrideText !== "string") setAiChatInput("");
    const timeStr = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    setAiChatMessages((prev) => [
      ...prev,
      { role: "user", text, time: timeStr },
    ]);

    const instant = tryInstantReply(text);
    if (instant) {
      const t = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      setAiChatMessages((prev) => [
        ...prev,
        { role: "ai", text: instant, time: t, shareable: true },
      ]);
      return;
    }

    setAiChatLoading(true);
    try {
      const { system, userMessage } = buildSystemPrompt(text);
      const aiLang = getAiLang();
      const langInstruction =
        aiLang !== "English"
          ? `\n\nIMPORTANT: Reply ENTIRELY in ${aiLang}. Do not use English.`
          : "";

      // Abort any running stream
      if (chatAbortRef.current) chatAbortRef.current.abort();
      const controller = new AbortController();
      chatAbortRef.current = controller;

      const resp = await fetch(`${AI_BACKEND_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMessage || text,
          language: selectedLang.split("-")[0],
          systemOverride: system + langInstruction,
          meetingContext: true,
        }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40000)]),
      });

      if (!resp.ok) {
        const t = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        const failure = await resp.json().catch(() => ({}));
        setAiChatMessages((prev) => [
          ...prev,
          { role: "ai", text: failure.error || "Unable to reach AI assistant.", time: t },
        ]);
        setAiChatLoading(false);
        return;
      }

      // ── Stream SSE tokens into a live-updating AI message ──
      const t = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      // Push an empty AI message that we'll update token-by-token
      setAiChatMessages((prev) => [
        ...prev,
        { role: "ai", text: "", time: t, streaming: true },
      ]);

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        // Parse SSE lines
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const payload = JSON.parse(line.slice(6));
            if (payload.token) {
              accumulated += payload.token;
              const current = accumulated;
              setAiChatMessages((prev) => {
                const updated = [...prev];
                const last = updated[updated.length - 1];
                if (last && last.streaming) {
                  updated[updated.length - 1] = { ...last, text: current };
                }
                return updated;
              });
            }
            if (payload.done) {
              // Mark as no longer streaming
              setAiChatMessages((prev) => {
                const updated = [...prev];
                const last = updated[updated.length - 1];
                if (last && last.streaming) {
                  updated[updated.length - 1] = {
                    ...last,
                    text: payload.reply || accumulated,
                    streaming: false,
                    shareable: true,
                  };
                }
                return updated;
              });
            }
            if (payload.error) {
              setAiChatMessages((prev) => {
                const updated = [...prev];
                const last = updated[updated.length - 1];
                if (last && last.streaming) {
                  updated[updated.length - 1] = {
                    ...last,
                    text: "AI error: " + payload.error,
                    streaming: false,
                  };
                }
                return updated;
              });
            }
          } catch {}
        }
      }

      // Ensure streaming flag is cleared
      setAiChatMessages((prev) => {
        const updated = [...prev];
        const last = updated[updated.length - 1];
        if (last && last.streaming) {
          updated[updated.length - 1] = { ...last, streaming: false, text: "The response ended before completion. Try again." };
        }
        return updated;
      });
    } catch (err) {
      if (err.name === "AbortError") {
        setAiChatLoading(false);
        return;
      }
      const t = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
      const failure = { role: "ai", text: err.name === "TimeoutError"
        ? "The assistant request timed out. Try again."
        : "Connection error. Try again.", time: t };
      setAiChatMessages((prev) => prev.at(-1)?.streaming
        ? [...prev.slice(0, -1), failure] : [...prev, failure]);
    }
    setAiChatLoading(false);
  };

  // ── AI Speak — start listening ────────────────────────────────────────────
  const startAiSpeakListening = () => {
    if (aiSpeakListening || aiSpeakLoading) return;
    stopAiSpeakTTS();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return alert("Speech recognition not supported.");

    // Prime AudioContext during user gesture (stays active for later audio playback)
    if (!ttsAudioCtxRef.current || ttsAudioCtxRef.current.state === "closed") {
      ttsAudioCtxRef.current = new (
        window.AudioContext || window.webkitAudioContext
      )();
    }
    if (ttsAudioCtxRef.current.state === "suspended") {
      ttsAudioCtxRef.current.resume();
    }

    // Chrome: warm up SpeechSynthesis during user gesture
    const synth = window.speechSynthesis;
    if (synth) {
      synth.cancel();
      const warmUp = new SpeechSynthesisUtterance(" ");
      warmUp.volume = 0;
      warmUp.rate = 10;
      synth.speak(warmUp);
      synth.getVoices();
    }

    // Always abort and discard old instance — a finished/errored instance cannot be restarted
    if (aiSpeakRecRef.current) {
      try {
        aiSpeakRecRef.current.abort();
      } catch {}
      aiSpeakRecRef.current = null;
    }

    // Always create a fresh SpeechRecognition instance
    {
      const rec = new SR();
      rec.lang = selectedLang;
      rec.interimResults = false;
      rec.continuous = false;
      aiSpeakRecRef.current = rec;

      rec.onstart = () => setAiSpeakListening(true);
      rec.onend = () => {
        aiSpeakRecRef.current = null;
        setAiSpeakListening(false);
      };
      rec.onerror = (e) => {
        aiSpeakRecRef.current = null;
        setAiSpeakListening(false);
        if (e.error === "network") {
          const t = new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });
          setAiSpeakMessages((prev) => [
            ...prev,
            {
              role: "ai",
              text: "⚠️ Microphone / network error. Please check your mic permissions and that the page is served over localhost or HTTPS, then tap again.",
              time: t,
              id: Date.now(),
            },
          ]);
        }
      };

      rec.onresult = (e) => {
        if (!e.results?.length) return;
        const spokenText = e.results[0][0].transcript.trim();
        if (!spokenText) return;
        const timeStr = new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        setAiSpeakMessages((prev) => [
          ...prev,
          { role: "user", text: spokenText, time: timeStr },
        ]);
        setAiSpeakLoading(true);

        const instant = tryInstantReply(spokenText);
        if (instant) {
          const t = new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          });
          const msgId = Date.now();
          setAiSpeakMessages((prev) => [
            ...prev,
            { role: "ai", text: instant, time: t, id: msgId },
          ]);
          setAiChatMessages((prev) => [
            ...prev,
            { role: "user", text: spokenText, time: t },
            { role: "ai", text: instant, time: t, shareable: true },
          ]);
          setAiSpeakLoading(false);
          setTimeout(() => playAiSpeakTTSRef.current?.(instant, msgId), 200);
          return;
        }

        const { system, userMessage } = buildSystemPrompt(spokenText);
        const aiLang = getAiLang();
        const langInstruction =
          aiLang !== "English"
            ? `\n\nIMPORTANT: Reply ENTIRELY in ${aiLang}. Do not use English.`
            : "";

        speakAbortRef.current?.abort();
        const controller = new AbortController();
        speakAbortRef.current = controller;
        fetch(`${AI_BACKEND_URL}/api/chat-simple`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40000)]),
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: userMessage || spokenText,
            language: selectedLangRef.current.split("-")[0],
            systemOverride: system + langInstruction,
          meetingContext: true,
          }),
        })
          .then(async (r) => {
            const result = await r.json();
            if (!r.ok) throw new Error(result.error || "The assistant request failed.");
            return result;
          })
          .then((j) => {
            if (controller.signal.aborted) return;
            const t = new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });
            const replyText = j.reply || "No response.";
            const msgId = Date.now();
            setAiSpeakMessages((prev) => [
              ...prev,
              { role: "ai", text: replyText, time: t, id: msgId },
            ]);
            setAiChatMessages((prev) => [
              ...prev,
              { role: "user", text: spokenText, time: t },
              { role: "ai", text: replyText, time: t, shareable: Boolean(j.reply) },
            ]);
            setAiSpeakLoading(false);
            setTimeout(
              () => { if (!controller.signal.aborted) playAiSpeakTTSRef.current?.(replyText, msgId); },
              200,
            );
          })
          .catch((error) => {
            if (controller.signal.aborted) return;
            const t = new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            });
            const msgId = Date.now();
            setAiSpeakMessages((prev) => [
              ...prev,
              { role: "ai", text: error.name === "TimeoutError"
                ? "The assistant request timed out. Try again."
                : error.message || "Connection error.", time: t, id: msgId },
            ]);
            setAiSpeakLoading(false);
          });
      };

      try {
        rec.start();
      } catch {}
    }
  };

  const stopAiSpeakListening = () => {
    if (aiSpeakRecRef.current && aiSpeakListening) {
      try {
        aiSpeakRecRef.current.stop();
      } catch {}
    }
    setAiSpeakListening(false);
  };

  // ── TTS playback ──────────────────────────────────────────────────────────
  const playAiSpeakTTS = (text, msgId) => {
    const synth = window.speechSynthesis;
    const wasSamePlaying = aiSpeakPlayingRef.current === msgId;

    // Always cancel any active Audio / SpeechSynthesis / pending TTS before toggling or starting new audio
    stopAiSpeakTTS();
    if (wasSamePlaying) return;

    const sessionId = ttsSessionRef.current;

    // Optional: mute meeting mic while AI speaks
    onMuteMic?.();

    // Primary: Server TTS via Audio element (supports all languages via Google Translate TTS)
    const tryServerTTS = async () => {
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      try {
        const resp = await fetch(`${AI_BACKEND_URL}/api/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, language: selectedLangRef.current }),
          signal: controller.signal,
        });
        const data = await resp.json();
        if (sessionId !== ttsSessionRef.current) return true;
        if (data.audio) {
          const audio = new Audio(
            `data:${data.mime || "audio/mpeg"};base64,${data.audio}`,
          );
          audio.volume = 0.85;
          ttsAudioRef.current = audio;
          aiSpeakPlayingRef.current = msgId;
          setAiSpeakPlayingId(msgId);
          setPendingAutoPlayId(null);
          audio.onended = () => {
            if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
            if (sessionId === ttsSessionRef.current) {
              aiSpeakPlayingRef.current = null;
              setAiSpeakPlayingId(null);
            }
          };
          audio.onerror = () => {
            if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
            if (sessionId !== ttsSessionRef.current) return;
            aiSpeakPlayingRef.current = null;
            setAiSpeakPlayingId(null);
            // If audio playback fails, try browser TTS
            ttsSilenceTimerRef.current = setTimeout(() => {
              if (sessionId === ttsSessionRef.current) tryBrowserTTS();
            }, 50);
          };
          await audio.play();
          if (sessionId !== ttsSessionRef.current) {
            try {
              audio.pause();
              audio.currentTime = 0;
            } catch { /* ignore */ }
            return true;
          }
          return true;
        }
        // Server returned useBrowserTTS — fall through
      } catch (err) {
        if (err?.name === "AbortError" || sessionId !== ttsSessionRef.current) return true;
      } finally {
        if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
      }
      return false;
    };

    // Fallback: browser speechSynthesis with voice matching
    const tryBrowserTTS = () => {
      if (sessionId !== ttsSessionRef.current) return true;
      if (!synth) {
        setPendingAutoPlayId(msgId);
        return false;
      }

      const voices = synth.getVoices();
      if (voices.length === 0) {
        const onVoices = () => {
          if (sessionId === ttsSessionRef.current) tryBrowserTTS();
        };
        synth.addEventListener("voiceschanged", onVoices, {
          once: true,
        });
        // Also retry after 500ms in case voiceschanged doesn't fire
        if (ttsVoiceRetryTimerRef.current) clearTimeout(ttsVoiceRetryTimerRef.current);
        ttsVoiceRetryTimerRef.current = setTimeout(() => {
          ttsVoiceRetryTimerRef.current = null;
          if (sessionId !== ttsSessionRef.current) return;
          const v = synth.getVoices();
          if (v.length > 0) tryBrowserTTS();
        }, 500);
        return true;
      }

      if (synth.speaking || synth.pending) synth.cancel();

      const lang = selectedLangRef.current;
      const langPrefix = lang.split("-")[0].toLowerCase();

      // Normalize comparisons (some browsers use underscores: te_IN vs te-IN)
      const norm = (s) => (s || "").replace(/_/g, "-").toLowerCase();

      let voice =
        voices.find((v) => norm(v.lang) === norm(lang)) ||
        voices.find((v) => norm(v.lang).startsWith(langPrefix + "-")) ||
        voices.find(
          (v) =>
            norm(v.lang).startsWith(langPrefix) &&
            v.name.toLowerCase().includes("google"),
        ) ||
        voices.find((v) => norm(v.lang).startsWith(langPrefix)) ||
        // Last resort: use default or first available voice
        voices.find((v) => v.default) ||
        voices[0];

      const utter = new SpeechSynthesisUtterance(text);
      utter.voice = voice;
      utter.lang = voice.lang;
      utter.rate = 0.9;
      utter.volume = 0.7;
      utter.pitch = 1;
      utter.onstart = () => {
        if (sessionId !== ttsSessionRef.current) {
          synth.cancel();
          return;
        }
        aiSpeakPlayingRef.current = msgId;
        setAiSpeakPlayingId(msgId);
        setPendingAutoPlayId(null);
      };
      utter.onend = () => {
        if (sessionId !== ttsSessionRef.current) return;
        aiSpeakPlayingRef.current = null;
        setAiSpeakPlayingId(null);
        if (ttsResumeTimerRef.current) {
          clearInterval(ttsResumeTimerRef.current);
          ttsResumeTimerRef.current = null;
        }
      };
      utter.onerror = () => {
        if (sessionId !== ttsSessionRef.current) return;
        aiSpeakPlayingRef.current = null;
        setAiSpeakPlayingId(null);
        if (ttsResumeTimerRef.current) {
          clearInterval(ttsResumeTimerRef.current);
          ttsResumeTimerRef.current = null;
        }
        setPendingAutoPlayId(msgId);
      };

      synth.speak(utter);

      // Chrome bug: speech pauses after ~15s
      if (ttsResumeTimerRef.current) clearInterval(ttsResumeTimerRef.current);
      ttsResumeTimerRef.current = setInterval(() => {
        if (sessionId !== ttsSessionRef.current || !synth.speaking) {
          clearInterval(ttsResumeTimerRef.current);
          ttsResumeTimerRef.current = null;
          return;
        }
        synth.pause();
        synth.resume();
      }, 10000);

      // Detect silent block
      if (ttsSilenceTimerRef.current) clearTimeout(ttsSilenceTimerRef.current);
      ttsSilenceTimerRef.current = setTimeout(() => {
        ttsSilenceTimerRef.current = null;
        if (sessionId === ttsSessionRef.current && !synth.speaking && !synth.pending) {
          setPendingAutoPlayId(msgId);
        }
      }, 500);

      return true;
    };

    tryServerTTS().then((played) => {
      if (!played && sessionId === ttsSessionRef.current) {
        ttsSilenceTimerRef.current = setTimeout(() => {
          ttsSilenceTimerRef.current = null;
          if (sessionId === ttsSessionRef.current) tryBrowserTTS();
        }, 100);
      }
    });
  };

  // Keep ref so speech recognition callback can call the latest version
  const playAiSpeakTTSRef = useRef(playAiSpeakTTS);
  playAiSpeakTTSRef.current = playAiSpeakTTS;

  // ── Transcript helpers ────────────────────────────────────────────────────
  const transcriptSpeakers = [
    ...new Set(meetingTranscript.map((e) => e.speaker)),
  ];
  const filteredTranscript =
    transcriptFilter === "all"
      ? meetingTranscript
      : meetingTranscript.filter((e) => e.speaker === transcriptFilter);

  const truncateText = (text, maxLen = 80) =>
    text.length > maxLen ? text.slice(0, maxLen) + "..." : text;

  const handleTranscriptTap = (entry) => {
    setAiChatInput(
      `Explain this point by ${entry.speaker}: ${entry.text.length > 50 ? entry.text.slice(0, 50) + "..." : entry.text}`,
    );
    setAiMode("chat");
  };

  // ── JSX ───────────────────────────────────────────────────────────────────
  return (
    <aside className={`ai-panel ${open ? "open" : ""}`}>
      {/* Header */}
      <div className="ai-panel-header">
        <div className="ai-panel-title-group">
          <h3 className="ai-panel-title">AI Assistant</h3>
          <span className="ai-panel-subtitle">Private to you</span>
        </div>
        <select
          className="ai-lang-select"
          value={selectedLang}
          onChange={(e) => setSelectedLang(e.target.value)}
          title="Select language"
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
        {aiChatMessages.length > 0 && aiMode === "chat" && (
          <button
            type="button"
            className="ai-panel-clear"
            onClick={() => {
              setAiChatMessages([]);
              setConfirmShareIdx(null);
            }}
            title="Clear AI chat history"
            aria-label="Clear chat"
          >
            Clear
          </button>
        )}
        <button
          type="button"
          className="ai-panel-close"
          onClick={() => {
            stopAiSpeakTTS();
            onClose?.();
          }}
          aria-label="Close AI Assistant"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {/* Content */}
      <div className="ai-panel-content">
        {/* Mode switcher */}
        <div className="ai-mode-switcher">
          <button
            className={`ai-mode-tab${aiMode === "chat" ? " active" : ""}`}
            onClick={() => {
              if (aiMode !== "chat") stopAiSpeakTTS();
              setAiMode("chat");
            }}
          >
            Chat with AI
          </button>
          <button
            className={`ai-mode-tab${aiMode === "speak" ? " active" : ""}`}
            onClick={() => setAiMode("speak")}
          >
            Speak with AI
          </button>
          <button
            className={`ai-mode-tab${aiMode === "transcript" ? " active" : ""}`}
            onClick={() => {
              if (aiMode !== "transcript") stopAiSpeakTTS();
              setAiMode("transcript");
            }}
          >
            Transcript
          </button>
        </div>

        <div className="ai-mode-content">
          {/* ── Chat tab ── */}
          {aiMode === "chat" && (
            <div className="ai-chat-container">
              {aiChatMessages.length === 0 ? (
                <div className="ai-chat-empty">
                  <svg
                    width="48"
                    height="48"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#cccccc"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 2l2.09 6.26L20 10l-5.91 1.74L12 18l-2.09-6.26L4 10l5.91-1.74L12 2z" />
                  </svg>
                  <p className="ai-chat-empty-title">
                    Ask me anything about this meeting
                  </p>
                  <p className="ai-chat-empty-sub">
                    I can summarize, search, and clarify what&apos;s been
                    discussed.
                    {meetingTranscript.length === 0
                      ? "\n\nTip: Transcript is captured automatically when you speak."
                      : ""}
                  </p>
                </div>
              ) : (
                <div className="ai-chat-messages">
                  {aiChatMessages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`ai-msg ${m.role === "user" ? "ai-msg-user" : "ai-msg-ai"}${m.streaming ? " ai-msg-streaming" : ""}`}
                    >
                      <span className="ai-msg-text">{m.text}</span>
                      {!m.streaming && m.role === "ai" && m.text && (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <span className="ai-msg-time">{m.time}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              className="ai-share-trigger"
                              onClick={() => {
                                navigator.clipboard?.writeText(m.text).catch(() => {});
                                setCopiedMsgIdx(idx);
                                setTimeout(() => setCopiedMsgIdx((prev) => (prev === idx ? null : prev)), 1800);
                              }}
                            >
                              {copiedMsgIdx === idx ? "Copied" : "Copy"}
                            </button>
                            {onShareAnswer && m.shareable && (
                              confirmShareIdx === idx ? (
                                <div className="ai-share-confirm">
                                  <button
                                    type="button"
                                    className="ai-share-btn confirm"
                                    onClick={() => {
                                      onShareAnswer(m.text);
                                      setConfirmShareIdx(null);
                                    }}
                                  >
                                    Confirm share
                                  </button>
                                  <button
                                    type="button"
                                    className="ai-share-btn cancel"
                                    onClick={() => setConfirmShareIdx(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="ai-msg-time ai-share-trigger"
                                  onClick={() => setConfirmShareIdx(idx)}
                                >
                                  Share to meeting chat
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      )}
                      {!m.streaming && m.role === "user" && (
                        <span className="ai-msg-time">{m.time}</span>
                      )}
                    </div>
                  ))}
                  {aiChatLoading &&
                    !aiChatMessages.some((m) => m.streaming) && (
                      <div className="ai-msg ai-msg-ai ai-msg-typing">
                        <span className="ai-typing-dot"></span>
                        <span className="ai-typing-dot"></span>
                        <span className="ai-typing-dot"></span>
                      </div>
                    )}
                  <div ref={aiChatEndRef} />
                </div>
              )}

              {!connected && (
                <div className="ai-connection-note">
                  Connecting to room… Transcript updates will appear once connected.
                </div>
              )}
              <div className="ai-quick-chips">
                {["Summarize recent discussion", "What did the host say?", "Action items", "Explain current topic"].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="ai-quick-chip"
                    disabled={aiChatLoading}
                    onClick={() => void sendAiChatMessage(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <div className="ai-chat-input-bar">
                <input
                  type="text"
                  className="ai-chat-input"
                  placeholder="Ask anything or type @name..."
                  value={aiChatInput}
                  onChange={(e) => setAiChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      sendAiChatMessage();
                    }
                  }}
                  disabled={aiChatLoading}
                />
                <button
                  className="ai-chat-send"
                  onClick={sendAiChatMessage}
                  disabled={aiChatLoading || !aiChatInput.trim()}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                </button>
              </div>
            </div>
          )}

          {/* ── Speak tab ── */}
          {aiMode === "speak" && (
            <div className="ai-speak-container">
              {aiSpeakMessages.length === 0 && !aiSpeakListening ? (
                <div className="ai-speak-empty">
                  <svg
                    width="48"
                    height="48"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#cccccc"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </svg>
                  <p className="ai-speak-empty-title">Tap the mic to speak</p>
                  <p className="ai-speak-empty-sub">
                    AI listens only to your voice, not the meeting audio.
                  </p>
                </div>
              ) : (
                <div className="ai-speak-messages">
                  {aiSpeakMessages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`ai-msg ${m.role === "user" ? "ai-msg-user" : "ai-msg-ai"}`}
                    >
                      <span className="ai-msg-text">{m.text}</span>
                      <div className="ai-msg-footer">
                        <span className="ai-msg-time">{m.time}</span>
                        {m.role === "ai" && m.id && (
                          <button
                            type="button"
                            className={`ai-speak-tts-btn${aiSpeakPlayingId === m.id ? " playing" : ""}${pendingAutoPlayId === m.id ? " pending-play" : ""}`}
                            aria-label={aiSpeakPlayingId === m.id ? "Stop speech" : "Play speech"}
                            title={aiSpeakPlayingId === m.id ? "Stop speech" : "Play speech"}
                            aria-pressed={aiSpeakPlayingId === m.id}
                            onClick={() => {
                              setPendingAutoPlayId(null);
                              playAiSpeakTTS(m.text, m.id);
                            }}
                          >
                            {aiSpeakPlayingId === m.id ? (
                              <svg
                                width="13"
                                height="13"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <rect x="6" y="6" width="12" height="12" rx="2" />
                              </svg>
                            ) : (
                              <svg
                                width="14"
                                height="14"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                              </svg>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {aiSpeakLoading && (
                    <div className="ai-msg ai-msg-ai ai-msg-typing">
                      <span className="ai-typing-dot"></span>
                      <span className="ai-typing-dot"></span>
                      <span className="ai-typing-dot"></span>
                    </div>
                  )}
                  <div ref={aiSpeakEndRef} />
                </div>
              )}

              <div className="ai-speak-input-bar">
                <button
                  className={`ai-mic-btn${aiSpeakListening ? " listening" : ""}`}
                  onClick={
                    aiSpeakListening
                      ? stopAiSpeakListening
                      : startAiSpeakListening
                  }
                  disabled={aiSpeakLoading}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill={aiSpeakListening ? "#000" : "none"}
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </svg>
                </button>
                <span className="ai-mic-label">
                  {aiSpeakListening ? "Listening..." : "Tap to speak"}
                </span>
              </div>
            </div>
          )}

          {/* ── Transcript tab ── */}
          {aiMode === "transcript" && (
            <div className="ai-transcript-container">
              <div className="ai-transcript-filter-row">
                <select
                  className="ai-transcript-select"
                  value={transcriptFilter}
                  onChange={(e) => setTranscriptFilter(e.target.value)}
                >
                  <option value="all">All speakers</option>
                  {transcriptSpeakers.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                {transcriptFilter !== "all" && (
                  <span className="ai-filter-chip">
                    {transcriptFilter}
                    <button
                      className="ai-filter-chip-clear"
                      onClick={() => setTranscriptFilter("all")}
                    >
                      ×
                    </button>
                  </span>
                )}
              </div>

              <div className="ai-transcript-list">
                {filteredTranscript.length === 0 ? (
                  <p className="ai-transcript-empty">
                    {meetingTranscript.length === 0
                      ? "No transcript yet. Speak in the meeting to see transcript entries here."
                      : "No entries for this speaker."}
                  </p>
                ) : (
                  filteredTranscript.map((entry, idx) => (
                    <div
                      key={idx}
                      className="ai-transcript-entry"
                      onClick={() => handleTranscriptTap(entry)}
                      title="Click to ask AI about this"
                    >
                      <div className="ai-transcript-entry-top">
                        <strong className="ai-transcript-speaker">
                          {entry.speaker}
                        </strong>
                        <span className="ai-transcript-time">{entry.time}</span>
                      </div>
                      <span className="ai-transcript-text">
                        {truncateText(entry.text)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
