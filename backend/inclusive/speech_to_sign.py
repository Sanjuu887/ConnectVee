"""Sentence-level Speech-to-Sign sequencing using validated vocabulary and clips."""

from __future__ import annotations

import importlib.util
import logging
import os
import re
import threading
from typing import Any

from .capabilities import SIGN_CLIPS_DIR, TEXT_WORDS, local_clip_name
from .media_assets import DEFAULT_CLIP_DURATION_MS, clip_metadata

logger = logging.getLogger(__name__)

SENTENCE_SPLIT_PATTERN = re.compile(r"[.!?;]+")
TOKEN_PATTERN = re.compile(r",|[^\W_]+(?:['’-][^\W_]+)*", re.UNICODE)

KNOWN_GLOSSES = {
    "egypt": "EGYPT",
    "football": "FOOTBALL",
    "hello": "HELLO",
    "thanks": "THANK-YOU",
    "yes": "YES",
    "no": "NO",
    "help": "HELP",
    "okay": "OKAY",
    "i": "I",
    "iam": "I AM",
    "you": "YOU",
    "my": "MY",
    "your": "YOUR",
    "love": "LOVE",
    "today": "TODAY",
    "what": "WHAT",
    "when": "WHEN",
    "where": "WHERE",
}

CONTRACTIONS = {
    "i'm": ("i", "am"),
    "you're": ("you", "are"),
    "he's": ("he", "is"),
    "she's": ("she", "is"),
    "it's": ("it", "is"),
    "we're": ("we", "are"),
    "they're": ("they", "are"),
    "what's": ("what", "is"),
    "where's": ("where", "is"),
    "when's": ("when", "is"),
    "don't": ("do", "not"),
    "doesn't": ("does", "not"),
    "didn't": ("did", "not"),
    "can't": ("can", "not"),
    "cannot": ("can", "not"),
    "won't": ("will", "not"),
    "wouldn't": ("would", "not"),
    "shouldn't": ("should", "not"),
    "couldn't": ("could", "not"),
    "isn't": ("is", "not"),
    "aren't": ("are", "not"),
    "wasn't": ("was", "not"),
    "weren't": ("were", "not"),
    "haven't": ("have", "not"),
    "hasn't": ("has", "not"),
    "hadn't": ("had", "not"),
}

# Exact morphological forms and unambiguous conversational equivalents -> TEXT_WORDS
LEMMA_MAP = {
    "hi": "hello",
    "hey": "hello",
    "yeah": "yes",
    "yep": "yes",
    "yup": "yes",
    "nope": "no",
    "ok": "okay",
    "alright": "okay",
    "me": "i",
    "myself": "i",
    "mine": "my",
    "yours": "your",
    "ages": "age",
    "books": "book",
    "calls": "call",
    "called": "call",
    "calling": "call",
    "cars": "car",
    "days": "day",
    "enjoys": "enjoy",
    "enjoyed": "enjoy",
    "enjoying": "enjoy",
    "excuses": "excuse",
    "excused": "excuse",
    "excusing": "excuse",
    "forgets": "forget",
    "forgot": "forget",
    "forgotten": "forget",
    "forgetting": "forget",
    "hates": "hate",
    "hated": "hate",
    "hating": "hate",
    "has": "have",
    "had": "have",
    "having": "have",
    "helps": "help",
    "helped": "help",
    "helping": "help",
    "holidays": "holiday",
    "loves": "love",
    "loved": "love",
    "loving": "love",
    "meets": "meet",
    "met": "meet",
    "meeting": "meet",
    "months": "month",
    "mornings": "morning",
    "names": "name",
    "named": "name",
    "naming": "name",
    "numbers": "number",
    "numbered": "number",
    "pictures": "picture",
    "plays": "play",
    "played": "play",
    "playing": "play",
    "reads": "read",
    "reading": "read",
    "rides": "ride",
    "rode": "ride",
    "ridden": "ride",
    "riding": "ride",
    "runs": "run",
    "ran": "run",
    "running": "run",
    "speaks": "speak",
    "spoke": "speak",
    "spoken": "speak",
    "speaking": "speak",
    "sports": "sport",
    "takes": "take",
    "took": "take",
    "taken": "take",
    "taking": "take",
    "thank": "thanks",
    "thanked": "thanks",
    "thanking": "thanks",
    "times": "time",
    "understands": "understand",
    "understood": "understand",
    "understanding": "understand",
    "years": "year",
}

# English function words omitted in Sign Language grammar (never invented as signs)
GRAMMAR_OMITTED_WORDS = {
    "a",
    "an",
    "the",
    "am",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "do",
    "does",
    "did",
    "will",
    "would",
    "shall",
    "should",
    "can",
    "could",
    "may",
    "might",
    "must",
    "to",
}

PRE_TEMPORAL_PREPOSITIONS = {"in", "on", "at", "for", "during"}
CLAUSE_CONJUNCTIONS = {"and", "but", "then", "so"}
GREETING_WORDS = {"hello", "excuse", "sorry", "thanks", "yes", "no", "okay"}
WH_WORDS = {"what", "when", "where"}
TIME_WORDS = {"today"}
TEMPORAL_NOUNS = {"day", "month", "year", "morning", "time", "holiday"}
POSSESSIVES = {"my", "your"}
PRONOUNS = {"i", "iam", "you"}
ADJECTIVES = {"good", "nice", "fun"}
NOUNS = {
    "age",
    "book",
    "car",
    "day",
    "egypt",
    "english",
    "football",
    "holiday",
    "month",
    "morning",
    "name",
    "number",
    "picture",
    "sport",
    "time",
    "year",
}
TRANSITIVE_VERBS = {
    "call",
    "enjoy",
    "forget",
    "hate",
    "have",
    "help",
    "love",
    "meet",
    "play",
    "read",
    "ride",
    "speak",
    "take",
    "understand",
}


class SpeechToSignService:
    """Sequences English speech into Sign Language grammar using valid sign mappings."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._model: Any = None
        self._library_installed = importlib.util.find_spec("sign_language_translator") is not None
        self._library_error: str | None = None
        self._sign_format_code = (
            os.environ.get("CONNECTVEE_SIGN_FORMAT") or os.environ.get("SIGNBRIDGE_SIGN_FORMAT", "video")
        ).strip().lower()
        if self._sign_format_code not in {"video", "landmarks"}:
            self._library_error = "CONNECTVEE_SIGN_FORMAT must be video or landmarks"
        elif self._library_installed:
            threading.Thread(
                target=self._initialize_model,
                name="connectvee-slt-init",
                daemon=True,
            ).start()

    @property
    def library_available(self) -> bool:
        with self._lock:
            return self._model is not None

    @property
    def library_installed(self) -> bool:
        return self._library_installed

    def _initialize_model(self) -> None:
        try:
            import sign_language_translator as slt

            sign_format = slt.get_sign_wrapper_class(self._sign_format_code)
            options = {}
            if self._sign_format_code == "landmarks":
                options["sign_embedding_model"] = "mediapipe-world"
            model = slt.models.ConcatenativeSynthesis(
                text_language=slt.languages.text.English(),
                sign_language=slt.languages.sign.PakistanSignLanguage(),
                sign_format=sign_format,
                **options,
            )
            with self._lock:
                self._model = model
            logger.info("Initialized optional sign_language_translator synthesis model.")
        except Exception as exc:
            with self._lock:
                self._library_error = exc.__class__.__name__
            logger.warning("sign_language_translator is unavailable: %s", self._library_error)

    @staticmethod
    def _expand_word(raw_word: str) -> list[str]:
        cleaned = raw_word.lower().replace("’", "'")
        if cleaned in CONTRACTIONS:
            return list(CONTRACTIONS[cleaned])
        if cleaned.endswith("'s") and len(cleaned) > 2:
            return [cleaned[:-2], "is"]
        return [cleaned]

    @classmethod
    def _tokenize_clause(cls, clause_text: str) -> list[str]:
        raw_tokens = TOKEN_PATTERN.findall(clause_text)
        expanded: list[str] = []
        for token in raw_tokens:
            if token == ",":
                continue
            expanded.extend(cls._expand_word(token))
        return expanded

    @staticmethod
    def _split_clauses(text: str) -> list[str]:
        clauses: list[str] = []
        subject_starters = {"i", "i'm", "iam", "you", "you're", "we", "they", "he", "she"}
        auxiliaries = {"do", "does", "did", "can", "could", "will", "would", "should", "is", "are", "was", "were"}
        wh_set = {"what", "when", "where"}
        greetings = {"hello", "hi", "hey", "thanks", "sorry", "yes", "no", "okay", "ok"}

        for sentence in SENTENCE_SPLIT_PATTERN.split(text):
            sentence = sentence.strip()
            if not sentence:
                continue
            raw_tokens = TOKEN_PATTERN.findall(sentence)
            current: list[str] = []

            def flush_current() -> None:
                if current:
                    clauses.append(" ".join(current))
                    current.clear()

            for idx, tok in enumerate(raw_tokens):
                lower = tok.lower().replace("’", "'")
                if tok == ",":
                    flush_current()
                    continue
                if lower in CLAUSE_CONJUNCTIONS and current and idx + 1 < len(raw_tokens):
                    flush_current()
                    continue

                if current:
                    cur_low = [t.lower().replace("’", "'") for t in current]
                    # 1. Greeting phrase followed by a new clause starter
                    is_greeting_only = (
                        (len(cur_low) == 1 and cur_low[0] in greetings)
                        or cur_low in (["thank", "you"], ["good", "morning"], ["excuse", "me"])
                    )
                    if is_greeting_only and (
                        lower in subject_starters
                        or lower in wh_set
                        or lower in {"my", "your", "how", "why", "who", "good"}
                    ):
                        flush_current()

                    # 2. Complete copular Wh-clause ("what is your name") followed by a new subject
                    elif (
                        cur_low[0] in wh_set
                        and len(cur_low) >= 3
                        and cur_low[-1] not in auxiliaries
                        and any(w in {"is", "are", "was", "were"} for w in cur_low[1:])
                        and lower in subject_starters
                    ):
                        flush_current()

                    # 3. Complete non-Wh clause followed by a new Wh-question ("... where is ...")
                    elif (
                        cur_low[0] not in wh_set
                        and lower in wh_set
                        and idx + 1 < len(raw_tokens)
                        and raw_tokens[idx + 1].lower().replace("’", "'") in (auxiliaries | subject_starters | {"my", "your"})
                        and any(
                            LEMMA_MAP.get(w, w) in (TRANSITIVE_VERBS | {"run"})
                            for w in cur_low
                        )
                    ):
                        flush_current()

                current.append(tok)
            flush_current()
        return clauses

    @classmethod
    def _normalize_phrase_and_drop_grammar(cls, words: list[str]) -> list[str]:
        """Apply multi-word sign mappings, safe lemmatization, and grammatical omission."""
        normalized: list[str] = []
        i = 0
        while i < len(words):
            word = words[i]
            next_word = words[i + 1] if i + 1 < len(words) else ""

            if word == "i" and next_word == "am":
                normalized.append("iam")
                i += 2
                continue
            if word == "thank" and next_word == "you":
                normalized.append("thanks")
                i += 2
                continue
            if word == "excuse" and next_word == "me":
                normalized.append("excuse")
                i += 2
                continue
            if word == "all" and next_word == "right":
                normalized.append("okay")
                i += 2
                continue
            if word in PRE_TEMPORAL_PREPOSITIONS:
                # Drop "in/on/at/for" before articles or supported temporal/pronoun targets
                lookahead = next_word
                if lookahead in {"a", "an", "the"} and i + 2 < len(words):
                    lookahead = words[i + 2]
                mapped_ahead = LEMMA_MAP.get(lookahead, lookahead)
                if mapped_ahead in (TIME_WORDS | TEMPORAL_NOUNS | PRONOUNS | {"holiday"}):
                    i += 1
                    continue

            if word in GRAMMAR_OMITTED_WORDS:
                i += 1
                continue

            # Omit expletive/dummy "it" in copular clauses like "what time is it" or "it is good"
            if word == "it":
                prev_word = words[i - 1] if i > 0 else ""
                if next_word in {"is", "was"} or prev_word in {"is", "was"}:
                    i += 1
                    continue

            mapped = LEMMA_MAP.get(word, word)
            normalized.append(mapped)
            i += 1

        return normalized

    @staticmethod
    def _group_units(words: list[str]) -> list[tuple[str, list[str]]]:
        """Group words into grammatical units: (kind, [word, ...])."""
        units: list[tuple[str, list[str]]] = []
        i = 0
        while i < len(words):
            w = words[i]
            nxt = words[i + 1] if i + 1 < len(words) else ""
            nxt2 = words[i + 2] if i + 2 < len(words) else ""

            # Greeting phrase: "good morning"
            if w == "good" and nxt == "morning":
                units.append(("greeting", ["good", "morning"]))
                i += 2
                continue

            # Temporal phrases: "every day/month/year/morning/time"
            if w == "every" and nxt in TEMPORAL_NOUNS:
                units.append(("time", ["every", nxt]))
                i += 2
                continue

            # Standalone temporal adverb
            if w in TIME_WORDS:
                units.append(("time", [w]))
                i += 1
                continue

            # Standalone "morning" at start/end (when not "good morning" or "my/your morning")
            if w == "morning" and (i == 0 or i == len(words) - 1):
                units.append(("time", ["morning"]))
                i += 1
                continue

            # Greeting / discourse marker
            if w in GREETING_WORDS and i == 0:
                units.append(("greeting", [w]))
                i += 1
                continue

            # Wh-question phrase ("what time", "what number", etc. or bare wh-word)
            if w in WH_WORDS:
                if w == "what" and nxt in {"time", "number", "age", "day", "month", "year"}:
                    units.append(("wh", [w, nxt]))
                    i += 2
                else:
                    units.append(("wh", [w]))
                    i += 1
                continue

            # Negation
            if w == "not":
                units.append(("neg", ["not"]))
                i += 1
                continue

            # Possessive + optional adjective + noun -> NP
            if w in POSSESSIVES:
                if nxt in ADJECTIVES and nxt2 in NOUNS:
                    units.append(("np", [w, nxt, nxt2]))
                    i += 3
                    continue
                if nxt in NOUNS:
                    units.append(("np", [w, nxt]))
                    i += 2
                    continue

            # Adjective + noun -> NP
            if w in ADJECTIVES and nxt in NOUNS:
                units.append(("np", [w, nxt]))
                i += 2
                continue

            # "nice meet you" idiomatic greeting
            if w == "nice" and nxt == "meet":
                if nxt2 in PRONOUNS:
                    units.append(("idiom", ["nice", "meet", nxt2]))
                    i += 3
                else:
                    units.append(("idiom", ["nice", "meet"]))
                    i += 2
                continue

            if w in TRANSITIVE_VERBS:
                units.append(("verb", [w]))
                i += 1
                continue

            if w in PRONOUNS or w in NOUNS:
                units.append(("np", [w]))
                i += 1
                continue

            if w in TEXT_WORDS:
                units.append(("other", [w]))
                i += 1
                continue

            units.append(("unknown", [w]))
            i += 1

        return units

    @staticmethod
    def _sequence_clause_units(units: list[tuple[str, list[str]]]) -> list[str]:
        """Order units into Sign Language grammar: Greeting -> Time -> Subject -> Object -> Verb -> Neg -> Wh."""
        greetings: list[list[str]] = []
        times: list[list[str]] = []
        wh_items: list[list[str]] = []
        negs: list[list[str]] = []
        body: list[tuple[str, list[str]]] = []

        # Leading greetings stay in order at the start
        idx = 0
        while idx < len(units) and units[idx][0] == "greeting":
            greetings.append(units[idx][1])
            idx += 1

        for kind, words in units[idx:]:
            if kind == "time":
                times.append(words)
            elif kind == "wh":
                wh_items.append(words)
            elif kind == "neg":
                negs.append(words)
            else:
                body.append((kind, words))

        # Reorder Verb + Object -> Object + Verb (SOV) in body
        reordered_body: list[list[str]] = []
        b_idx = 0
        while b_idx < len(body):
            kind, words = body[b_idx]
            if kind == "verb" and b_idx + 1 < len(body):
                next_kind, next_words = body[b_idx + 1]
                if next_kind in {"np", "other"}:
                    reordered_body.append(next_words)
                    reordered_body.append(words)
                    b_idx += 2
                    continue
            reordered_body.append(words)
            b_idx += 1

        ordered_groups = greetings + times + reordered_body + negs + wh_items
        return [word for group in ordered_groups for word in group]

    def _sequence_sentence(self, clause_text: str) -> list[str]:
        raw_words = self._tokenize_clause(clause_text)
        normalized = self._normalize_phrase_and_drop_grammar(raw_words)
        if not normalized:
            return []
        units = self._group_units(normalized)
        return self._sequence_clause_units(units)

    def translate(self, text: str) -> dict[str, Any]:
        clauses = self._split_clauses(text)
        if not clauses:
            return {
                "text": text,
                "tokens": [],
                "glosses": [],
                "unknown_words": [],
                "sentences": [],
                "engine": "sentence-grammar-sequencer",
                "message": "No signable words were found.",
                "media_available": False,
            }

        model = self._get_model()
        all_tokens: list[dict[str, Any]] = []
        sentence_entries: list[dict[str, Any]] = []

        for sent_index, clause in enumerate(clauses):
            sequenced_words = self._sequence_sentence(clause)
            if not sequenced_words:
                continue
            clause_tokens = [
                self._make_token(word, model, sentence_index=sent_index)
                for word in sequenced_words
            ]
            all_tokens.extend(clause_tokens)
            sentence_entries.append(
                {
                    "text": clause,
                    "glosses": [token["gloss"] for token in clause_tokens],
                    "tokens": clause_tokens,
                }
            )

        if not all_tokens:
            return {
                "text": text,
                "tokens": [],
                "glosses": [],
                "unknown_words": [],
                "sentences": [],
                "engine": "sentence-grammar-sequencer",
                "message": "No signable content words were found in this phrase.",
                "media_available": False,
            }

        unknown_words = [token["token"] for token in all_tokens if token["kind"] == "unknown"]
        supported_count = len(all_tokens) - len(unknown_words)
        message = None
        if unknown_words:
            message = (
                "Not in the supported reference word list: "
                + ", ".join(dict.fromkeys(unknown_words))
                + ". No clip or sign was invented for those words."
            )
        elif not any(token["media_url"] for token in all_tokens):
            message = "No local clip assets were found; showing the supported glosses."
        elif supported_count:
            message = "Sequenced into sign-language grammar using available reference signs."

        return {
            "text": text,
            "tokens": all_tokens,
            "glosses": [token["gloss"] for token in all_tokens],
            "unknown_words": list(dict.fromkeys(unknown_words)),
            "sentences": sentence_entries,
            "engine": (
                "sentence-grammar+slt+reference-clips"
                if model
                else "sentence-grammar+reference-clips"
            ),
            "media_available": any(token["media_url"] for token in all_tokens),
            "message": message,
        }

    def _make_token(
        self, word: str, model: Any, *, sentence_index: int = 0
    ) -> dict[str, Any]:
        if word not in TEXT_WORDS:
            return {
                "token": word,
                "gloss": "UNSUPPORTED",
                "kind": "unknown",
                "source": "not-in-reference-word-list",
                "media_url": None,
                "preview_url": None,
                "duration_ms": 1100,
                "sentence_index": sentence_index,
            }

        gloss = self._library_gloss(word, model) if model else None
        gloss = gloss or KNOWN_GLOSSES.get(word, word.replace("_", " ").upper())
        clip = local_clip_name(word)
        if clip:
            duration_ms, video_codec = clip_metadata(SIGN_CLIPS_DIR / clip)
        else:
            duration_ms, video_codec = DEFAULT_CLIP_DURATION_MS, ""
        preview_stem = clip.rsplit(".", 1)[0] if clip else None
        return {
            "token": word,
            "gloss": gloss,
            "kind": "clip" if clip else "gloss",
            "source": "amal-reference-clip" if clip else "reference-word-list",
            "media_url": f"/api/sign-assets/{clip}" if clip else None,
            "preview_url": f"/api/sign-assets/{preview_stem}.gif" if preview_stem else None,
            "video_codec": video_codec,
            "duration_ms": duration_ms,
            "sentence_index": sentence_index,
        }

    def _get_model(self):
        with self._lock:
            return self._model

    @staticmethod
    def _library_gloss(word: str, model: Any) -> str | None:
        """Ask optional SLT language rules for a gloss without downloading assets."""
        try:
            text_language = model.text_language
            sign_language = model.sign_language
            prepared = text_language.preprocess(word)
            glosses: list[str] = []
            for sentence in text_language.sentence_tokenize(prepared):
                tokens = text_language.tokenize(sentence)
                tags = text_language.get_tags(tokens)
                tokens, tags, contexts = sign_language.restructure_sentence(tokens, tags=tags)
                entries = sign_language.tokens_to_sign_dicts(tokens, tags=tags, contexts=contexts)
                sign_keys = sign_language.SignDictKeys
                for entry in entries:
                    alternatives = entry.get(sign_keys.SIGNS.value, [])
                    if alternatives:
                        glosses.extend(str(sign) for sign in alternatives[0])
            return " ".join(glosses).replace("_", " ").upper() or None
        except Exception as exc:
            logger.debug("SLT gloss lookup unavailable for %s: %s", word, exc)
            return None
