

from faster_whisper import WhisperModel
from langchain_community.llms import Ollama
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
import os

# --- Configuration ---
SELECTED_MODEL = "qwen3:8b"
WHISPER_MODEL_SIZE = "large-v2"
DEVICE = "cpu"  # Change to "cpu" if you don't have a GPU
COMPUTE_TYPE = "int8"  # Change to "int8" for CPU

def transcribe_file(filepath: str) -> str:
    """
    Transcribe audio file to text using faster-whisper.
    """
    model = WhisperModel(WHISPER_MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
    segments, info = model.transcribe(filepath, beam_size=5)
    full_transcript = "".join(segment.text for segment in segments)
    return full_transcript

def summarize_text(transcript: str) -> str:
    """
    Summarize transcript using LangChain LLM (Ollama).
    Returns Markdown with Summary, Key Decisions, Action Items.
    """
    llm = Ollama(model=SELECTED_MODEL)
    prompt_template = ChatPromptTemplate.from_template(
        """
        You are an expert meeting assistant. Analyze the following meeting transcript and provide a structured set of notes.
        The output should be in Markdown format and must include the following sections:

        1.  **Summary:** A concise paragraph summarizing the main topics of the discussion.
        2.  **Key Decisions:** A bulleted list of any important decisions that were made.
        3.  **Action Items:** A bulleted list of all action items, stating the task and who is responsible.

        Here is the transcript:
        ---
        {transcript}
        ---
        """
    )
    chain = prompt_template | llm | StrOutputParser()
    notes = chain.invoke({"transcript": transcript})
    return notes
