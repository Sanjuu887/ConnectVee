import assert from "node:assert/strict";
import test from "node:test";
import {
  CAPTION_LANGUAGES,
  TRANSLATION_TARGET_LANGUAGES,
  detectCaptionLanguage,
  isSupportedRecognitionLanguage,
  normalizeCaptionText,
  resolveRecognitionLocale,
  upsertCaptionEntry,
} from "./captionEngine.js";

test("registry exposes prioritized real BCP-47 locales including Telugu and Indian languages", () => {
  const codes = new Set(CAPTION_LANGUAGES.map((l) => l.code));
  for (const required of [
    "en-US", "en-IN", "en-GB",
    "te-IN", "hi-IN", "ta-IN", "kn-IN", "ml-IN", "bn-IN", "mr-IN",
    "es-ES", "fr-FR", "de-DE",
  ]) {
    assert.ok(codes.has(required), `Missing required locale ${required}`);
    assert.equal(isSupportedRecognitionLanguage(required), true);
  }
  assert.equal(isSupportedRecognitionLanguage("auto"), true);
  assert.equal(isSupportedRecognitionLanguage("xx-ZZ"), false);
  assert.ok(TRANSLATION_TARGET_LANGUAGES.some((l) => l.code === "te"));
});

test("resolveRecognitionLocale honors explicit choice and falls back safely in auto mode", () => {
  assert.equal(resolveRecognitionLocale("te-IN", "en-US", "en-US"), "te-IN");
  assert.equal(resolveRecognitionLocale("auto", "hi-IN", "en-US"), "hi-IN");
  assert.equal(resolveRecognitionLocale("auto", "invalid", "te-IN"), "te-IN");
  assert.equal(resolveRecognitionLocale("auto", "invalid", "fr"), "fr-FR");
  assert.equal(resolveRecognitionLocale("auto", "invalid", "zz-ZZ"), "en-US");
});

test("detectCaptionLanguage detects Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, and Marathi scripts accurately", () => {
  assert.equal(detectCaptionLanguage("నమస్కారం అందరికీ, మీటింగ్‌కు స్వాగతం", "en-US").language, "te-IN");
  assert.equal(detectCaptionLanguage("नमस्ते दोस्तों बैठक शुरू करते हैं", "en-US").language, "hi-IN");
  assert.equal(detectCaptionLanguage("வணக்கம் அனைவருக்கும் நல்வரவு", "en-US").language, "ta-IN");
  assert.equal(detectCaptionLanguage("ನಮಸ್ಕಾರ ಎಲ್ಲರಿಗೂ ಸ್ವಾಗತ", "en-US").language, "kn-IN");
  assert.equal(detectCaptionLanguage("നമസ്കാരം എല്ലാവർക്കും സ്വാഗതം", "en-US").language, "ml-IN");
  assert.equal(detectCaptionLanguage("নমস্কার সবাইকে মিটিংয়ে স্বাগতম", "en-US").language, "bn-IN");
  assert.equal(detectCaptionLanguage("तुम्ही कसे आहात, मीटिंग सुरू आहे", "hi-IN").language, "mr-IN");
  // Preserves Marathi on neutral Devanagari without Marathi cues
  assert.equal(detectCaptionLanguage("बैठक शुरू", "mr-IN").language, "mr-IN");
});

test("detectCaptionLanguage detects Japanese, Korean, Chinese, Arabic, Russian, Spanish, French, German", () => {
  assert.equal(detectCaptionLanguage("こんにちは、会議を始めましょう", "en-US").language, "ja-JP");
  assert.equal(detectCaptionLanguage("안녕하세요 회의를 시작합니다", "en-US").language, "ko-KR");
  assert.equal(detectCaptionLanguage("大家好我们开始会议吧", "en-US").language, "zh-CN");
  assert.equal(detectCaptionLanguage("مرحبا بالجميع لنبدأ الاجتماع", "en-US").language, "ar-SA");
  assert.equal(detectCaptionLanguage("Привет всем давайте начнем встречу", "en-US").language, "ru-RU");
  assert.equal(detectCaptionLanguage("Hola a todos gracias por la reunión con el equipo", "en-US").language, "es-ES");
  assert.equal(detectCaptionLanguage("Bonjour à tous merci pour la réunion avec nous", "en-US").language, "fr-FR");
  assert.equal(detectCaptionLanguage("Hallo zusammen wir starten das Meeting mit der Gruppe", "en-US").language, "de-DE");
});

test("detectCaptionLanguage preserves last reliable language on single/ambiguous words (hysteresis)", () => {
  const single = detectCaptionLanguage("ok", "te-IN");
  assert.equal(single.language, "te-IN");
  assert.equal(single.source, "preserved");

  const latinSingle = detectCaptionLanguage("hola", "en-IN");
  assert.equal(latinSingle.language, "en-IN");
  assert.equal(latinSingle.source, "preserved");

  const englishVariant = detectCaptionLanguage("Hello everyone we are ready for the meeting", "en-IN");
  assert.equal(englishVariant.language, "en-IN");
});

test("normalizeCaptionText cleans whitespace while preserving Telugu and other Unicode scripts", () => {
  assert.equal(normalizeCaptionText("  Hello   world  ,  how are you ? "), "Hello world, how are you?");
  assert.equal(normalizeCaptionText("  నమస్కారం   అందరికీ  "), "నమస్కారం అందరికీ");
  assert.equal(normalizeCaptionText("  नमस्ते   । "), "नमस्ते।");
});

test("upsertCaptionEntry manages interim -> final replacement, deduplication, and never downgrades finalized text", () => {
  const finalized = new Set();
  let list = [];

  // Interim update creates an unfinalized slot
  list = upsertCaptionEntry(
    list,
    { id: 1, senderId: "p1", speaker: "Arjun", text: "Hello ev", isFinal: false, utteranceId: "u1", serverTs: 1000 },
    finalized,
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].isFinal, false);
  assert.equal(list[0].text, "Hello ev");

  // Second interim replaces in place
  list = upsertCaptionEntry(
    list,
    { id: 2, senderId: "p1", speaker: "Arjun", text: "Hello everyone", isFinal: false, utteranceId: "u1", serverTs: 1200 },
    finalized,
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].text, "Hello everyone");
  assert.equal(list[0].isFinal, false);

  // Final locks in the sentence without duplicating
  list = upsertCaptionEntry(
    list,
    { id: 3, senderId: "p1", speaker: "Arjun", text: "Hello everyone, welcome.", isFinal: true, utteranceId: "u1", serverTs: 1500 },
    finalized,
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].isFinal, true);
  assert.equal(list[0].text, "Hello everyone, welcome.");

  // Stale interim or duplicate final for u1 is ignored
  list = upsertCaptionEntry(
    list,
    { id: 4, senderId: "p1", speaker: "Arjun", text: "Hello ev", isFinal: false, utteranceId: "u1", serverTs: 1600 },
    finalized,
  );
  list = upsertCaptionEntry(
    list,
    { id: 5, senderId: "p1", speaker: "Arjun", text: "Hello everyone, welcome.", isFinal: true, utteranceId: "u1", serverTs: 1700 },
    finalized,
  );
  assert.equal(list.length, 1);
  assert.equal(list[0].text, "Hello everyone, welcome.");

  // Separate speaker with same utteranceId does not collide
  list = upsertCaptionEntry(
    list,
    { id: 6, senderId: "p2", speaker: "Priya", text: "నమస్కారం అందరికీ", isFinal: true, utteranceId: "u1", language: "te-IN", serverTs: 1800 },
    finalized,
  );
  assert.equal(list.length, 2);
  assert.equal(list[1].speaker, "Priya");
  assert.equal(list[1].language, "te-IN");
  assert.equal(list[1].text, "నమస్కారం అందరికీ");
});

test("upsertCaptionEntry suppresses immediate legacy duplicate final captions without utteranceId", () => {
  let list = [];
  list = upsertCaptionEntry(list, { id: 1, senderId: "p1", speaker: "A", text: "Good morning", isFinal: true, serverTs: 5000 });
  list = upsertCaptionEntry(list, { id: 2, senderId: "p1", speaker: "A", text: "Good morning", isFinal: true, serverTs: 5800 });
  assert.equal(list.length, 1);
  // After > 2s, repeating the phrase is allowed
  list = upsertCaptionEntry(list, { id: 3, senderId: "p1", speaker: "A", text: "Good morning", isFinal: true, serverTs: 8500 });
  assert.equal(list.length, 2);
});
