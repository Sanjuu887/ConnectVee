// Pure multilingual caption language registry, script-based language detection
// with confidence hysteresis, normalization, and interim/final deduplication.
//
// Supported speech recognition locales match browser Web Speech API (Chromium)
// and backend/inclusive/speech_to_text.py (Google recognize_google fallback).

export const CAPTION_LANGUAGES = [
  { code: "en-US", label: "English (US)", short: "EN", base: "en", native: "English (US)" },
  { code: "en-IN", label: "English (India)", short: "EN-IN", base: "en", native: "English (India)" },
  { code: "en-GB", label: "English (UK)", short: "EN-GB", base: "en", native: "English (UK)" },
  { code: "te-IN", label: "Telugu", short: "TE", base: "te", native: "తెలుగు" },
  { code: "hi-IN", label: "Hindi", short: "HI", base: "hi", native: "हिन्दी" },
  { code: "ta-IN", label: "Tamil", short: "TA", base: "ta", native: "தமிழ்" },
  { code: "kn-IN", label: "Kannada", short: "KN", base: "kn", native: "ಕನ್ನಡ" },
  { code: "ml-IN", label: "Malayalam", short: "ML", base: "ml", native: "മലയാളം" },
  { code: "bn-IN", label: "Bengali", short: "BN", base: "bn", native: "বাংলা" },
  { code: "mr-IN", label: "Marathi", short: "MR", base: "mr", native: "मराठी" },
  { code: "es-ES", label: "Spanish", short: "ES", base: "es", native: "Español" },
  { code: "fr-FR", label: "French", short: "FR", base: "fr", native: "Français" },
  { code: "de-DE", label: "German", short: "DE", base: "de", native: "Deutsch" },
  { code: "pt-BR", label: "Portuguese", short: "PT", base: "pt", native: "Português" },
  { code: "ja-JP", label: "Japanese", short: "JA", base: "ja", native: "日本語" },
  { code: "ko-KR", label: "Korean", short: "KO", base: "ko", native: "한국어" },
  { code: "zh-CN", label: "Chinese", short: "ZH", base: "zh", native: "中文" },
  { code: "ar-SA", label: "Arabic", short: "AR", base: "ar", native: "العربية" },
  { code: "ru-RU", label: "Russian", short: "RU", base: "ru", native: "Русский" },
];

export const SUPPORTED_RECOGNITION_CODES = new Set(CAPTION_LANGUAGES.map((l) => l.code));

export const TRANSLATION_TARGET_LANGUAGES = [
  { code: "en", label: "English" },
  { code: "te", label: "Telugu (తెలుగు)" },
  { code: "hi", label: "Hindi (हिन्दी)" },
  { code: "ta", label: "Tamil (தமிழ்)" },
  { code: "kn", label: "Kannada (ಕನ್ನಡ)" },
  { code: "ml", label: "Malayalam (മലയാളം)" },
  { code: "bn", label: "Bengali (বাংলা)" },
  { code: "mr", label: "Marathi (मराठी)" },
  { code: "es", label: "Spanish (Español)" },
  { code: "fr", label: "French (Français)" },
  { code: "de", label: "German (Deutsch)" },
  { code: "pt", label: "Portuguese (Português)" },
  { code: "ja", label: "Japanese (日本語)" },
  { code: "ko", label: "Korean (한국어)" },
  { code: "zh", label: "Chinese (中文)" },
  { code: "ar", label: "Arabic (العربية)" },
  { code: "ru", label: "Russian (Русский)" },
];

export const MAX_CAPTION_HISTORY = 80;
export const DEFAULT_CONFIDENCE_THRESHOLD = 0.65;

const LANG_MAP = new Map(CAPTION_LANGUAGES.map((l) => [l.code, l]));

export function getLanguageMeta(code) {
  if (code === "auto") return { code: "auto", label: "Auto-detect", short: "AUTO", base: "auto", native: "Auto" };
  return LANG_MAP.get(code) || { code: code || "en-US", label: code || "English", short: String(code || "EN").slice(0, 5).toUpperCase(), base: String(code || "en").split("-")[0], native: code || "English" };
}

export function isSupportedRecognitionLanguage(code) {
  return code === "auto" || SUPPORTED_RECOGNITION_CODES.has(code);
}

/**
 * Resolve a concrete BCP-47 locale for SpeechRecognition / backend WAV fallback.
 * If mode is "auto", returns lastReliable if valid, else a supported browser locale or "en-IN".
 */
export function resolveRecognitionLocale(selectedLanguage, lastReliable = "en-US", browserLang = "") {
  if (selectedLanguage && selectedLanguage !== "auto" && SUPPORTED_RECOGNITION_CODES.has(selectedLanguage)) {
    return selectedLanguage;
  }
  if (lastReliable && SUPPORTED_RECOGNITION_CODES.has(lastReliable)) {
    return lastReliable;
  }
  if (browserLang && SUPPORTED_RECOGNITION_CODES.has(browserLang)) {
    return browserLang;
  }
  const base = String(browserLang || "").split("-")[0].toLowerCase();
  const match = CAPTION_LANGUAGES.find((l) => l.base === base);
  return match ? match.code : "en-US";
}

/**
 * Clean caption whitespace and punctuation spacing while preserving all Unicode scripts
 * (Telugu, Devanagari, Tamil, Kannada, Malayalam, Bengali, Arabic, CJK, Cyrillic, etc.).
 */
export function normalizeCaptionText(rawText) {
  if (typeof rawText !== "string") return "";
  return rawText
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?।॥])/g, "$1")
    .trim();
}

const SCRIPT_PATTERNS = [
  { code: "te-IN", regex: /[\u0C00-\u0C7F]/g }, // Telugu
  { code: "ta-IN", regex: /[\u0B80-\u0BFF]/g }, // Tamil
  { code: "kn-IN", regex: /[\u0C80-\u0CFF]/g }, // Kannada
  { code: "ml-IN", regex: /[\u0D00-\u0D7F]/g }, // Malayalam
  { code: "bn-IN", regex: /[\u0980-\u09FF]/g }, // Bengali
  { code: "devanagari", regex: /[\u0900-\u097F]/g }, // Hindi / Marathi
  { code: "ar-SA", regex: /[\u0600-\u06FF]/g }, // Arabic
  { code: "ru-RU", regex: /[\u0400-\u04FF]/g }, // Cyrillic
  { code: "ko-KR", regex: /[\uAC00-\uD7AF\u1100-\u11FF]/g }, // Hangul
  { code: "kana", regex: /[\u3040-\u30FF]/g }, // Japanese Hiragana/Katakana
  { code: "cjk", regex: /[\u4E00-\u9FFF]/g }, // Chinese / Japanese Kanji
];

const LATIN_STOPWORDS = {
  "en-US": new Set(["the", "and", "is", "are", "you", "this", "that", "have", "with", "for", "can", "will", "not", "we", "to", "in", "of", "please", "meeting", "hello", "thanks", "yes"]),
  "es-ES": new Set(["el", "la", "los", "las", "de", "que", "y", "en", "un", "una", "por", "para", "con", "es", "hola", "gracias", "pero", "como", "esta", "estamos"]),
  "fr-FR": new Set(["le", "la", "les", "de", "et", "est", "une", "pour", "dans", "que", "nous", "vous", "bonjour", "merci", "mais", "avec", "sur", "pas", "cest"]),
  "de-DE": new Set(["der", "die", "das", "und", "ist", "ein", "eine", "wir", "sie", "ich", "nicht", "mit", "für", "auf", "hallo", "danke", "aber", "auch", "von"]),
  "pt-BR": new Set(["o", "a", "os", "as", "de", "que", "e", "em", "um", "uma", "para", "com", "não", "olá", "obrigado", "mas", "como", "você", "está", "nos"]),
};

const MARATHI_HINTS = new Set(["आहे", "आहोत", "नाही", "काय", "कसं", "तुम्ही", "आम्ही", "करा", "धन्यवाद", "नमस्कार", "आहेत", "पण"]);

/**
 * Detect spoken caption language from transcript text with confidence scoring
 * and hysteresis so single ambiguous words never trigger rapid language flapping.
 *
 * Returns: { language, confidence, source: "detected" | "preserved" }
 */
export function detectCaptionLanguage(text, prevLanguage = "en-US", minConfidence = DEFAULT_CONFIDENCE_THRESHOLD) {
  const safePrev = SUPPORTED_RECOGNITION_CODES.has(prevLanguage) ? prevLanguage : "en-US";
  const normalized = normalizeCaptionText(text);
  if (!normalized) {
    return { language: safePrev, confidence: 0, source: "preserved" };
  }

  // Strip punctuation/digits/whitespace to measure actual letter characters
  const letters = normalized.replace(/[\s\d.,;:!?'"()[\]{}<>@#$%^&*+=/\\|`~।॥\-_]/g, "");
  const totalLetters = letters.length;
  const words = normalized.toLowerCase().split(/\s+/).filter(Boolean);

  if (totalLetters < 3) {
    return { language: safePrev, confidence: 0, source: "preserved" };
  }

  // 1. Check non-Latin scripts first (strong deterministic signal)
  const counts = {};
  for (const { code, regex } of SCRIPT_PATTERNS) {
    const matches = letters.match(regex);
    if (matches && matches.length > 0) {
      counts[code] = matches.length;
    }
  }

  // Japanese prefers Kana when mixed with Kanji
  const jpCount = (counts.kana || 0) + (counts.kana ? counts.cjk || 0 : 0);
  if (jpCount > 0 && jpCount / totalLetters >= minConfidence) {
    return { language: "ja-JP", confidence: Math.min(0.99, jpCount / totalLetters), source: "detected" };
  }
  if ((counts.cjk || 0) / totalLetters >= minConfidence) {
    return { language: "zh-CN", confidence: Math.min(0.99, counts.cjk / totalLetters), source: "detected" };
  }

  for (const [code, count] of Object.entries(counts)) {
    if (code === "kana" || code === "cjk") continue;
    const ratio = count / totalLetters;
    if (ratio >= minConfidence) {
      // Single very short non-Latin word still accepted only if >= 4 codepoints
      if (totalLetters < 4) {
        return { language: safePrev, confidence: ratio * 0.5, source: "preserved" };
      }
      if (code === "devanagari") {
        const hasMarathiCue = words.some((w) => MARATHI_HINTS.has(w));
        if (hasMarathiCue) {
          return { language: "mr-IN", confidence: Math.min(0.92, ratio * 0.92), source: "detected" };
        }
        // Preserve Marathi if user/previous detection already established Marathi
        if (safePrev === "mr-IN") {
          return { language: "mr-IN", confidence: Math.min(0.85, ratio * 0.85), source: "preserved" };
        }
        return { language: "hi-IN", confidence: Math.min(0.94, ratio * 0.94), source: "detected" };
      }
      return { language: code, confidence: Math.min(0.99, ratio), source: "detected" };
    }
  }

  // 2. Latin-script languages require >= 2 words so single words ("ok", "no", "si") never flip language
  if (words.length < 2) {
    return { language: safePrev, confidence: 0.25, source: "preserved" };
  }

  let bestCode = null;
  let bestScore = 0;
  let secondScore = 0;
  for (const [code, stopSet] of Object.entries(LATIN_STOPWORDS)) {
    let hits = 0;
    for (const w of words) {
      const clean = w.replace(/^[^a-zà-öø-ÿ]+|[^a-zà-öø-ÿ]+$/gi, "");
      if (stopSet.has(clean)) hits++;
    }
    const score = hits / words.length;
    if (score > bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestCode = code;
    } else if (score > secondScore) {
      secondScore = score;
    }
  }

  // Confidence scales by density and margin over runner-up language
  const margin = bestScore - secondScore;
  const confidence = Math.min(0.95, bestScore * 1.4 + margin * 0.8);
  if (bestCode && bestScore >= 0.25 && margin >= 0.15 && confidence >= minConfidence) {
    // Keep en-IN / en-GB variant when already selected for English
    if (bestCode === "en-US" && safePrev.startsWith("en-")) {
      return { language: safePrev, confidence, source: "preserved" };
    }
    return { language: bestCode, confidence, source: "detected" };
  }

  return { language: safePrev, confidence, source: "preserved" };
}

/**
 * Insert or update a caption entry with strict interim/final semantics:
 * - Interim updates replace only the matching unfinalized (senderId, utteranceId) row.
 * - Final entries finalize the matching interim slot (never duplicate).
 * - Stale interim updates for an already-finalized utteranceId are ignored.
 * - Original `text` is always preserved; optional `translatedText` lives separately.
 */
export function upsertCaptionEntry(list = [], entry = {}, finalizedKeys = null) {
  const text = normalizeCaptionText(entry.text);
  if (!text) return list;

  const isFinal = entry.isFinal !== false;
  const senderId = String(entry.senderId || entry.speaker || "unknown");
  const utteranceId = entry.utteranceId ? String(entry.utteranceId) : null;
  const dedupeKey = utteranceId ? `${senderId}:${utteranceId}` : null;

  if (dedupeKey && finalizedKeys) {
    if (finalizedKeys.has(dedupeKey)) {
      // Never overwrite or duplicate an already-finalized utterance
      return list;
    }
    if (isFinal) {
      finalizedKeys.add(dedupeKey);
      // Bound memory for long meetings
      if (finalizedKeys.size > 400) {
        const oldest = finalizedKeys.values().next().value;
        finalizedKeys.delete(oldest);
      }
    }
  }

  const nextEntry = {
    id: entry.id,
    senderId,
    speaker: entry.speaker || senderId,
    text,
    direction: entry.direction || "speech",
    time: entry.time || "",
    serverTs: typeof entry.serverTs === "number" ? entry.serverTs : Date.now(),
    isFinal,
    utteranceId,
    language: entry.language || "en-US",
    languageSource: entry.languageSource || "selected",
    translatedText: entry.translatedText || null,
    translatedLang: entry.translatedLang || null,
  };

  if (dedupeKey) {
    const existingIdx = list.findIndex(
      (item) => item.senderId === senderId && item.utteranceId === utteranceId,
    );
    if (existingIdx !== -1) {
      // Never downgrade a finalized sentence back to interim
      if (list[existingIdx].isFinal && !isFinal) {
        return list;
      }
      const copy = list.slice();
      copy[existingIdx] = {
        ...copy[existingIdx],
        ...nextEntry,
        id: copy[existingIdx].id,
      };
      return copy;
    }
  } else if (isFinal && list.length > 0) {
    // Legacy messages without utteranceId: suppress exact immediate duplicate from same speaker within 2s
    const last = list[list.length - 1];
    if (
      last.isFinal &&
      last.senderId === senderId &&
      last.text === text &&
      Math.abs(nextEntry.serverTs - (last.serverTs || 0)) < 2000
    ) {
      return list;
    }
  }

  return [...list.slice(-(MAX_CAPTION_HISTORY - 1)), nextEntry];
}
