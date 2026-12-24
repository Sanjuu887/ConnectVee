"""Bounded PCM WAV fallback adapted from ConnectVee_Integrated."""
import io
import wave

MAX_AUDIO_BYTES = 320_044  # 10 seconds of 16 kHz, mono PCM16

# BCP-47 locales accepted by both browser Web Speech API (Chromium) and
# SpeechRecognition's Google recognizer fallback (recognize_google).
LANGUAGES = frozenset({
    "en-US", "en-IN", "en-GB",
    "te-IN", "hi-IN", "ta-IN", "kn-IN", "ml-IN", "bn-IN", "mr-IN",
    "es-ES", "fr-FR", "de-DE", "pt-BR",
    "ja-JP", "ko-KR", "zh-CN", "ar-SA", "ru-RU",
})

# Base ISO 639-1 codes supported for optional text translation via Groq LLM.
TRANSLATION_LANG_NAMES = {
    "en": "English",
    "te": "Telugu",
    "hi": "Hindi",
    "ta": "Tamil",
    "kn": "Kannada",
    "ml": "Malayalam",
    "bn": "Bengali",
    "mr": "Marathi",
    "es": "Spanish",
    "fr": "French",
    "de": "German",
    "pt": "Portuguese",
    "ja": "Japanese",
    "ko": "Korean",
    "zh": "Chinese",
    "ar": "Arabic",
    "ru": "Russian",
}


def validate_wav(data):
    if not 44 < len(data) <= MAX_AUDIO_BYTES:
        raise ValueError("Invalid audio size")
    try:
        with wave.open(io.BytesIO(data), "rb") as source:
            frames = source.getnframes()
            if (source.getnchannels(), source.getsampwidth(), source.getframerate(), source.getcomptype()) != (1, 2, 16000, "NONE"):
                raise ValueError("Expected 16 kHz mono PCM16")
            if not 3200 <= frames <= 160000 or len(source.readframes(frames)) != frames * 2:
                raise ValueError("Invalid audio duration")
    except (wave.Error, EOFError, OverflowError) as exc:
        raise ValueError("Invalid WAV file") from exc


def transcribe_wav(data, language):
    """Real donor Google recognizer; never substitute test text on failure."""
    validate_wav(data)
    if language not in LANGUAGES:
        raise ValueError("Unsupported speech language")
    try:
        import speech_recognition as sr
    except ImportError as exc:
        raise RuntimeError("Speech transcription dependency unavailable") from exc
    recognizer = sr.Recognizer()
    recognizer.operation_timeout = 8
    try:
        with sr.AudioFile(io.BytesIO(data)) as source:
            audio = recognizer.record(source)
        text = recognizer.recognize_google(audio, language=language)
        return text.strip()[:2000] if isinstance(text, str) else ""
    except sr.UnknownValueError:
        return ""
    except Exception as exc:
        raise RuntimeError("Speech transcription provider unavailable") from exc
