import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  PlaySquare,
  FileText,
  Languages,
} from "lucide-react";
import { BACKEND_URL } from "../config/networkConfig";

const LANGUAGES = {
  en: "English",
  ta: "Tamil (தமிழ்)",
  te: "Telugu (తెలుగు)",
  hi: "Hindi (हिन्दी)",
  ja: "Japanese (日本語)",
  ko: "Korean (한국어)",
  zh: "Chinese (中文)",
  es: "Spanish (Español)",
  fr: "French (Français)",
  de: "German (Deutsch)",
  ar: "Arabic (العربية)",
  pt: "Portuguese (Português)",
  ru: "Russian (Русский)",
};

const formatSummaryText = (text) => {
  if (!text) return null;
  const lines = text.split("\n");
  const elements = [];

  lines.forEach((line, index) => {
    const trimmedLine = line.trim();
    if (!trimmedLine) {
      elements.push(<br key={`br-${index}`} />);
      return;
    }
    if (trimmedLine.startsWith("## ")) {
      const headerText = trimmedLine.replace("## ", "");
      if (headerText.toLowerCase() === "summary") return;
      elements.push(
        <div
          key={`h-${index}`}
          className="font-bold text-lg mt-4 mb-2 text-white/90"
        >
          {headerText}
        </div>,
      );
      return;
    }
    if (trimmedLine.startsWith("**") && trimmedLine.endsWith("**")) {
      const boldText = trimmedLine.replace(/\*\*/g, "");
      if (boldText.toLowerCase() === "summary") return;
      elements.push(
        <div
          key={`b-${index}`}
          className="font-bold text-lg mt-4 mb-2 text-white/90"
        >
          {boldText}
        </div>,
      );
      return;
    }
    if (trimmedLine.startsWith("- ") || trimmedLine.startsWith("• ")) {
      const bulletText = trimmedLine.substring(2);
      elements.push(
        <div
          key={`li-${index}`}
          className="pl-4 mb-1 relative before:content-['•'] before:absolute before:left-0 before:text-emerald-400"
        >
          {bulletText}
        </div>,
      );
      return;
    }
    elements.push(
      <div key={`p-${index}`} className="mb-2">
        {trimmedLine}
      </div>,
    );
  });
  return elements;
};

const formatTranscriptText = (text) => {
  if (!text) return null;
  const lines = text.split("\n");
  const elements = [];

  lines.forEach((line, index) => {
    const trimmedLine = line.trim();
    if (!trimmedLine) return;

    // Parses lines formatted as: [00:00:00] Host: Hello world
    const match = trimmedLine.match(/^\[(.*?)\]\s+(.*?):\s+(.*)$/);
    if (match) {
      const timestamp = match[1];
      const speaker = match[2];
      const content = match[3];

      const isHost = speaker.toLowerCase().includes("host");
      
      elements.push(
        <div key={`trans-${index}`} className="flex gap-4 mb-5 items-start px-2 py-1 hover:bg-white/[0.02] rounded-lg transition-colors">
          <div className="flex-shrink-0 w-16 text-white/30 text-xs font-mono mt-0.5 tracking-wider">
            {timestamp}
          </div>
          <div className="flex-1">
            <div className={`font-medium text-sm tracking-wide mb-1 flex items-center gap-2 ${isHost ? "text-emerald-400" : "text-blue-400"}`}>
              {speaker}
              {isHost && (
                <span className="text-[10px] tracking-widest uppercase bg-emerald-500/10 text-emerald-400 px-1.5 py-0.5 rounded-sm border border-emerald-500/20">
                  Host
                </span>
              )}
            </div>
            <div className="text-white/80 leading-relaxed text-[15px]">
              {content}
            </div>
          </div>
        </div>
      );
    } else {
      // Fallback for unformatted lines
      elements.push(
        <div key={`trans-${index}`} className="mb-2 text-white/60 text-sm italic">
          {trimmedLine}
        </div>
      );
    }
  });

  return elements;
};

export default function MeetingDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const videoRef = useRef(null);

  const [meeting, setMeeting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("summary");

  const [selectedLanguage, setSelectedLanguage] = useState("en");
  const [translatedSummary, setTranslatedSummary] = useState("");
  const [translatedTranscript, setTranslatedTranscript] = useState("");
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState("");

  useEffect(() => {
    let intervalId = null;

    const loadMeeting = async () => {
      try {
        const response = await fetch(`${BACKEND_URL}/meeting/${id}`);
        if (!response.ok) throw new Error("Failed to load meeting");
        const data = await response.json();
        setMeeting(data);

        // If the backend background task is still creating the summary, poll for it
        if (!data.summary || !data.transcript) {
          if (!intervalId) {
            intervalId = setInterval(loadMeeting, 5000);
          }
        } else {
          // Both are present, we can stop polling
          if (intervalId) {
            clearInterval(intervalId);
            intervalId = null;
          }
        }
      } catch (err) {
        setError("Failed to load meeting details.");
        if (intervalId) {
          clearInterval(intervalId);
          intervalId = null;
        }
      } finally {
        setLoading(false);
      }
    };
    
    loadMeeting();

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [id]);

  useEffect(() => {
    if (selectedLanguage === "en") {
      setTranslatedSummary("");
      setTranslatedTranscript("");
    }
  }, [selectedLanguage]);

  const translateContent = async (text, type, targetLang = null) => {
    const langToUse = targetLang || selectedLanguage;
    if (langToUse === "en" || !text) return;

    setTranslating(true);
    setTranslateError("");
    try {
      const response = await fetch(`${BACKEND_URL}/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: text,
          target_language: langToUse,
          source_language: "en",
        }),
      });
      if (response.ok) {
        const data = await response.json();
        if (data.error) {
          setTranslateError(`Translation failed: ${data.error}`);
        } else {
          if (type === "summary") setTranslatedSummary(data.translated_text);
          if (type === "transcript")
            setTranslatedTranscript(data.translated_text);
        }
      } else {
        setTranslateError("Translation service unavailable. Please try again.");
      }
    } catch (err) {
      console.error("Translation failed:", err);
      setTranslateError("Could not connect to translation service.");
    } finally {
      setTranslating(false);
    }
  };

  const handleLanguageChange = async (lang) => {
    setSelectedLanguage(lang);
    setTranslatedSummary("");
    setTranslatedTranscript("");
    setTranslateError("");

    if (lang === "en") return;

    if (activeTab === "summary" && meeting?.summary) {
      await translateContent(meeting.summary, "summary", lang);
    } else if (activeTab === "transcript" && meeting?.transcript) {
      await translateContent(meeting.transcript, "transcript", lang);
    }
  };

  const handleTabChange = async (tab) => {
    setActiveTab(tab);
    if (selectedLanguage !== "en") {
      if (tab === "summary" && meeting?.summary && !translatedSummary) {
        await translateContent(meeting.summary, "summary");
      } else if (
        tab === "transcript" &&
        meeting?.transcript &&
        !translatedTranscript
      ) {
        await translateContent(meeting.transcript, "transcript");
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen w-full bg-dark-900 flex items-center justify-center font-[Inter] text-white">
        <div className="flex flex-col items-center gap-4">
          <span className="relative flex h-8 w-8">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
            <span className="relative inline-flex rounded-full h-8 w-8 bg-emerald-500"></span>
          </span>
          <span className="text-white/50 animate-pulse text-sm tracking-widest font-medium">
            LOADING...
          </span>
        </div>
      </div>
    );
  }

  if (error || !meeting) {
    return (
      <div className="min-h-screen w-full bg-dark-900 p-8 font-[Inter] text-white">
        <div className="max-w-4xl mx-auto">
          <button
            onClick={() => navigate("/locker")}
            className="flex items-center gap-2 px-4 py-2 bg-white/4 hover:bg-white/10 rounded-lg text-white/60 hover:text-white transition-all w-max mb-8"
          >
            <ArrowLeft size={16} /> Back
          </button>
          <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-6 rounded-xl text-center">
            {error || "Meeting not found"}
          </div>
        </div>
      </div>
    );
  }

  const displaySummary =
    selectedLanguage === "en"
      ? meeting.summary
      : translatedSummary || meeting.summary;
  const displayTranscript =
    selectedLanguage === "en"
      ? meeting.transcript
      : translatedTranscript || meeting.transcript;

  const formatDate = (dateStr) => {
    if (!dateStr) return "";
    return new Date(dateStr).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="min-h-screen w-full bg-dark-900 overflow-y-auto font-[Inter] text-white p-8">
      <div className="max-w-5xl mx-auto">
        <header className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10 border-b border-white/5 pb-8">
          <div>
            <button
              onClick={() => navigate("/locker")}
              className="flex items-center gap-2 text-white/40 hover:text-white transition-all text-sm mb-4"
            >
              <ArrowLeft size={16} /> Back to Locker
            </button>
            <h1 className="text-3xl font-bold tracking-tight mb-2 text-white/95">
              {meeting.meeting_name}
            </h1>
            <div className="flex items-center gap-2 text-white/40 text-sm">
              <Calendar size={14} />
              {formatDate(meeting.created_at)}
            </div>
          </div>

          <div className="flex items-center gap-3 bg-white/2 border border-white/5 rounded-xl p-2">
            <div className="flex items-center gap-2 pl-2">
              <Languages size={18} className="text-emerald-400" />
              <span className="text-sm font-medium text-white/60">
                Language:
              </span>
            </div>
            <select
              value={selectedLanguage}
              onChange={(e) => handleLanguageChange(e.target.value)}
              disabled={translating}
              className="bg-white/5 border border-white/8 rounded-lg px-3 py-1.5 text-sm text-white/90 focus:outline-none focus:border-emerald-500/50 cursor-pointer disabled:opacity-50 appearance-none min-w-35"
            >
              {Object.entries(LANGUAGES).map(([code, name]) => (
                <option
                  key={code}
                  value={code}
                  className="bg-[#1a1a1a] text-white/90"
                >
                  {name}
                </option>
              ))}
            </select>
          </div>
        </header>

        {meeting.video_url && (
          <div className="bg-black border border-white/5 rounded-2xl overflow-hidden mb-10 shadow-2xl">
            <div className="bg-[#111111] px-4 py-3 flex items-center gap-2 border-b border-white/5">
              <PlaySquare size={16} className="text-emerald-400" />
              <span className="text-xs font-semibold tracking-wider text-white/50">
                RECORDING PLAYBACK
              </span>
            </div>
            <video
              ref={videoRef}
              src={`${BACKEND_URL}/video/${meeting.video_url.replace(/\\/g, "/").split("/").pop()}`}
              controls
              playsInline
              className="w-full max-h-125 outline-none"
            />
          </div>
        )}

        <div className="flex items-center gap-2 mb-6 border-b border-white/5">
          <button
            onClick={() => handleTabChange("summary")}
            className={`px-6 py-3 text-sm font-medium transition-all relative ${activeTab === "summary" ? "text-emerald-400" : "text-white/40 hover:text-white/80"}`}
          >
            AI Summary
            {activeTab === "summary" && (
              <div className="absolute bottom-0 left-0 w-full h-0.5 bg-emerald-400"></div>
            )}
          </button>
          <button
            onClick={() => handleTabChange("transcript")}
            className={`px-6 py-3 text-sm font-medium transition-all relative ${activeTab === "transcript" ? "text-emerald-400" : "text-white/40 hover:text-white/80"}`}
          >
            Full Transcript
            {activeTab === "transcript" && (
              <div className="absolute bottom-0 left-0 w-full h-0.5 bg-emerald-400"></div>
            )}
          </button>
        </div>

        <div className="bg-white/2 border border-white/5 rounded-2xl p-6 md:p-8 min-h-75">
          {translateError && (
            <div className="mb-4 px-4 py-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-sm flex items-center justify-between">
              <span>{translateError}</span>
              <button
                onClick={() => setTranslateError("")}
                className="ml-2 text-red-400/60 hover:text-red-400"
              >
                ✕
              </button>
            </div>
          )}
          {activeTab === "summary" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-semibold flex items-center gap-2 text-white/90">
                  <FileText size={20} className="text-emerald-400" /> Executive
                  Summary
                </h2>
                {translating && (
                  <span className="text-xs font-medium text-emerald-400 animate-pulse bg-emerald-500/10 px-3 py-1 rounded-full">
                    Translating...
                  </span>
                )}
              </div>

              {displaySummary ? (
                <div className="text-white/70 leading-relaxed space-y-2">
                  {formatSummaryText(displaySummary)}
                </div>
              ) : (
                <div className="text-center py-12 flex flex-col items-center gap-4">
                  <span className="relative flex h-10 w-10">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
                    <span className="relative inline-flex rounded-full h-10 w-10 bg-emerald-500"></span>
                  </span>
                  <div className="text-emerald-400 font-medium tracking-wide">
                    AI is Generating Summary...
                  </div>
                  <div className="text-white/40 text-sm">
                    This usually takes 10 to 30 seconds after a meeting ends.
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "transcript" && (
            <div>
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-semibold flex items-center gap-2 text-white/90">
                  <FileText size={20} className="text-emerald-400" /> Full
                  Transcript
                </h2>
                {translating && (
                  <span className="text-xs font-medium text-emerald-400 animate-pulse bg-emerald-500/10 px-3 py-1 rounded-full">
                    Translating...
                  </span>
                )}
              </div>

              {displayTranscript ? (
                <div className="bg-[#0a0a0a] rounded-xl p-6 max-h-150 overflow-y-auto border border-white/5">
                  {formatTranscriptText(displayTranscript)}
                </div>
              ) : (
                <div className="text-center py-12 flex flex-col items-center gap-4">
                  <span className="relative flex h-10 w-10">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
                    <span className="relative inline-flex rounded-full h-10 w-10 bg-emerald-500"></span>
                  </span>
                  <div className="text-emerald-400 font-medium tracking-wide">
                    AI is Transcribing Audio...
                  </div>
                  <div className="text-white/40 text-sm">
                    This usually takes 10 to 30 seconds after a meeting ends.
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
