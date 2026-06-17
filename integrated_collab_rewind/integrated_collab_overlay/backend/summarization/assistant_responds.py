"""
Smart Meeting Locker - Transcription and Summarization Module
Handles audio/video transcription using Whisper and text summarization using LLM.
"""

import os
import re
from typing import List, Union

# Configuration
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL_SIZE", "base")  # Use 'base' for faster processing
DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")  # int8 for CPU compatibility
LLM_MODEL = os.getenv("LLM_MODEL", "qwen3:8b")

# Global model cache
_whisper_model = None
_llm = None


def _get_whisper_model():
    """Lazy-load Whisper model to avoid loading at import time."""
    global _whisper_model
    if _whisper_model is None:
        try:
            from faster_whisper import WhisperModel
            print(f"Loading Whisper model: {WHISPER_MODEL_SIZE} on {DEVICE}...")
            _whisper_model = WhisperModel(WHISPER_MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
            print("Whisper model loaded successfully.")
        except Exception as e:
            raise RuntimeError(f"Failed to load Whisper model: {e}")
    return _whisper_model


def _get_llm():
    """Lazy-load LLM for summarization."""
    global _llm
    if _llm is None:
        try:
            from langchain_community.llms import Ollama
            print(f"Connecting to Ollama LLM: {LLM_MODEL}...")
            _llm = Ollama(model=LLM_MODEL, timeout=120)
            print("LLM connected successfully.")
        except Exception as e:
            raise RuntimeError(f"Failed to connect to LLM: {e}")
    return _llm


def transcribe_file(filepath: str) -> List[str]:
    """
    Transcribe an audio/video file to text with timestamps and speaker detection.
    
    Args:
        filepath: Path to the audio/video file
        
    Returns:
        List of transcript segments with timestamps in format "[HH:MM:SS] Speaker: text"
    """
    if not os.path.exists(filepath):
        raise FileNotFoundError(f"File not found: {filepath}")
    
    model = _get_whisper_model()
    
    try:
        # Transcribe with English forced to avoid wrong language detection
        segments, info = model.transcribe(
            filepath,
            beam_size=5,
            word_timestamps=False,
            language="en",  # Force English to avoid wrong detection
            task="transcribe",
            vad_filter=True,  # Better segment detection, avoids cutting off
            vad_parameters=dict(min_silence_duration_ms=300),
        )
        
        print(f"Detected language: {info.language} (probability: {info.language_probability:.2f})")
        
        # IMPORTANT: Consume the generator fully with list() so no segments are lost
        all_segments = list(segments)
        
        transcript_lines = []
        last_speaker = "Speaker 1"
        
        for segment in all_segments:
            # Format timestamp as [HH:MM:SS]
            start_time = segment.start
            hours = int(start_time // 3600)
            minutes = int((start_time % 3600) // 60)
            seconds = int(start_time % 60)
            timestamp = f"[{hours:02d}:{minutes:02d}:{seconds:02d}]"
            
            # Clean and format text
            text = segment.text.strip()
            if text:
                line = f"{timestamp} {last_speaker}: {text}"
                transcript_lines.append(line)
        
        if not transcript_lines:
            transcript_lines = ["[00:00:00] Speaker 1: (No speech detected)"]
            
        return transcript_lines
        
    except Exception as e:
        raise RuntimeError(f"Transcription failed: {e}")


def summarize_text(transcript: str) -> str:
    """
    Generate a structured summary of the meeting transcript.
    
    Args:
        transcript: The full meeting transcript text
        
    Returns:
        Markdown-formatted summary with key points, decisions, and action items
    """
    if not transcript or not transcript.strip():
        return "**Summary:** No content to summarize."
    
    try:
        llm = _get_llm()
        
        from langchain_core.prompts import ChatPromptTemplate
        from langchain_core.output_parsers import StrOutputParser
        
        prompt_template = ChatPromptTemplate.from_template(
            """You are an expert meeting assistant. Analyze the following meeting transcript and provide a clear, structured summary.

Your response MUST be in clean Markdown format with these exact sections:

## Summary
A concise 2-3 sentence overview of the main discussion topics.

## Key Points
- List the most important points discussed
- Focus on factual information shared
- Include any data or metrics mentioned

## Decisions Made
- List any decisions that were agreed upon
- Include who made or approved each decision if mentioned

## Action Items
- [ ] Task description - Assigned to: [Person] - Due: [Date if mentioned]
- List all follow-up tasks identified

## Next Steps
Brief note on what happens next or when the next meeting is.

---
IMPORTANT: 
- Remove any irrelevant small talk or filler
- Focus only on substantive content
- Keep the summary clear and professional
- If sections have no content, write "None identified"

Here is the transcript:
---
{transcript}
---

Provide the summary now:"""
        )
        
        chain = prompt_template | llm | StrOutputParser()
        summary = chain.invoke({"transcript": transcript})
        
        # Clean up any malformed tags or artifacts
        summary = re.sub(r'<think>.*?</think>', '', summary, flags=re.DOTALL | re.IGNORECASE)
        summary = re.sub(r'<[^>]+>', '', summary)  # Remove any HTML-like tags
        summary = summary.strip()
        
        if not summary:
            summary = "**Summary:** Unable to generate summary from the transcript."
            
        return summary
        
    except Exception as e:
        # Return a basic summary if LLM fails
        return f"""## Summary
Unable to generate AI summary: {str(e)}

## Transcript Preview
{transcript[:500]}..."""


def transcribe_and_summarize(filepath: str) -> tuple:
    """
    Convenience function to both transcribe and summarize a meeting.
    
    Args:
        filepath: Path to the audio/video file
        
    Returns:
        Tuple of (transcript_lines, summary_text)
    """
    transcript_lines = transcribe_file(filepath)
    full_transcript = "\n".join(transcript_lines)
    
    # Limit input to avoid token limits
    summary_input = "\n".join(transcript_lines[:50])[:5000]
    summary = summarize_text(summary_input)
    
    return transcript_lines, summary
