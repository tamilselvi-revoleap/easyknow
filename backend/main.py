
import io
import os
import re
import time
import random
import json
import uuid
import threading
import urllib.request
import urllib.error
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, Field
from google import genai


# ============================================================
# 1. ENVIRONMENT CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env", override=True)

GEMINI_API_KEY = (os.getenv("GEMINI_API_KEY") or "").strip()
GEMINI_FALLBACK_API_KEY = (os.getenv("GEMINI_FALLBACK_API_KEY") or "").strip()
GEMINI_API_KEYS_RAW = os.getenv("GEMINI_API_KEYS") or ""
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

VOICEBOX_BASE_URL = os.getenv(
    "VOICEBOX_BASE_URL",
    "http://127.0.0.1:17493"
).rstrip("/")

VOICE_PROFILE_ID = os.getenv("EASYKNOW_VOICE_PROFILE_ID")
TTS_PROVIDER = os.getenv(
    "TTS_PROVIDER",
    "voicebox" if VOICE_PROFILE_ID else "kokoro"
).strip().lower()
KOKORO_LANG_CODE = os.getenv("KOKORO_LANG_CODE", "a").strip() or "a"
KOKORO_VOICE = os.getenv("KOKORO_VOICE", "af_heart").strip() or "af_heart"
KOKORO_SPEED = float(os.getenv("KOKORO_SPEED", "1.0"))
KOKORO_DEVICE = os.getenv("KOKORO_DEVICE", "cpu").strip() or "cpu"
KOKORO_SAMPLE_RATE = 24000
VOICE_ENGINE = "kokoro"

MAX_GENERATION_WAIT = 90
GENERATION_POLL_INTERVAL = 0.75
MAX_TEXT_LENGTH = 100000
MAX_PROMPT_LENGTH = 3000
MAX_FOLLOWUP_LENGTH = 4000

# In-memory sessions and generated audio are cleared whenever FastAPI restarts.
SESSIONS = {}
AUDIO_STORE = {}
MAX_AUDIO_ITEMS = 100
SESSION_MAX_AGE_SECONDS = 24 * 60 * 60
_KOKORO_PIPELINE = None
_KOKORO_LOCK = threading.Lock()
_AUDIO_LOCK = threading.Lock()
_GEMINI_LOCK = threading.Lock()


# ============================================================
# 2. GEMINI INITIALIZATION
# ============================================================

def load_gemini_api_keys():
    """Collect deduplicated Gemini API keys in priority order."""
    candidates = [GEMINI_API_KEY, GEMINI_FALLBACK_API_KEY]
    candidates.extend(
        item.strip() for item in GEMINI_API_KEYS_RAW.split(",") if item.strip()
    )

    unique_keys = []
    for key in candidates:
        if key and key not in unique_keys:
            unique_keys.append(key)
    return unique_keys


GEMINI_CLIENTS = []
_active_gemini_index = 0
client = None

for idx, api_key in enumerate(load_gemini_api_keys()):
    try:
        GEMINI_CLIENTS.append(genai.Client(api_key=api_key))
    except Exception as error:
        print(f"Gemini initialization error (key #{idx + 1}):", str(error))

if GEMINI_CLIENTS:
    client = GEMINI_CLIENTS[0]
    print(f"Easyknow: Gemini initialized with {len(GEMINI_CLIENTS)} key(s).")
    print("Easyknow model:", GEMINI_MODEL)
else:
    print("WARNING: Gemini API key missing.")


# ============================================================
# 3. FASTAPI INITIALIZATION
# ============================================================

app = FastAPI(
    title="Easyknow API",
    description="AI explanation, independent follow-up prompts and speech",
    version="5.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://chatgpt.com",
        "https://chat.openai.com"
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"]
)


# ============================================================
# 4. REQUEST MODELS
# ============================================================

class ExplainRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=MAX_TEXT_LENGTH)
    # Empty means use Easyknow's built-in default explanation prompt.
    custom_prompt: str = Field(default="", max_length=MAX_PROMPT_LENGTH)


class FollowUpRequest(BaseModel):
    session_id: str = Field(..., min_length=1, max_length=100)
    question: str = Field(..., min_length=1, max_length=MAX_FOLLOWUP_LENGTH)
    # This prompt belongs only to this follow-up request.
    custom_prompt: str = Field(default="", max_length=MAX_PROMPT_LENGTH)


# ============================================================
# 5. SESSION MAINTENANCE
# ============================================================

def cleanup_expired_sessions():
    """Remove sessions older than 24 hours to limit memory growth."""
    now = time.time()
    expired = [
        session_id
        for session_id, session in SESSIONS.items()
        if now - session.get("created_at", now) > SESSION_MAX_AGE_SECONDS
    ]
    for session_id in expired:
        SESSIONS.pop(session_id, None)


# ============================================================
# 6. GEMINI ERROR HANDLING
# ============================================================

def extract_error_status_code(error):
    status_code = (
        getattr(error, "code", None)
        or getattr(error, "status_code", None)
    )
    try:
        return int(status_code)
    except (TypeError, ValueError):
        return None


def is_temporary_server_error(error):
    status_code = extract_error_status_code(error)
    message = str(error).upper()
    return status_code == 503 or "503 UNAVAILABLE" in message


def is_key_exhausted_or_invalid_error(error):
    """Return True when Gemini error indicates quota/rate-limit/key failure."""
    status_code = extract_error_status_code(error)
    message = str(error).upper()

    if status_code in (401, 403, 429):
        return True

    exhausted_markers = (
        "RESOURCE_EXHAUSTED",
        "QUOTA",
        "RATE_LIMIT",
        "RATE LIMIT",
        "EXHAUSTED",
        "API_KEY_INVALID",
        "API KEY",
        "PERMISSION_DENIED",
        "BILLING",
        "EXPIRED",
        "429",
    )
    return any(marker in message for marker in exhausted_markers)


def call_gemini(prompt):
    global _active_gemini_index

    if not GEMINI_CLIENTS:
        raise HTTPException(
            status_code=503,
            detail="Gemini API key is not configured."
        )

    total_keys = len(GEMINI_CLIENTS)
    with _GEMINI_LOCK:
        start_index = _active_gemini_index

    last_error = None

    for offset in range(total_keys):
        key_index = (start_index + offset) % total_keys
        active_client = GEMINI_CLIENTS[key_index]

        for attempt in range(3):
            try:
                response = active_client.models.generate_content(
                    model=GEMINI_MODEL,
                    contents=prompt
                )
                result = response.text
                if not result:
                    raise HTTPException(
                        status_code=502,
                        detail="Gemini returned an empty response."
                    )
                with _GEMINI_LOCK:
                    _active_gemini_index = key_index
                return result.strip()

            except HTTPException:
                raise
            except Exception as error:
                last_error = error

                if is_key_exhausted_or_invalid_error(error):
                    print(
                        f"Gemini key #{key_index + 1} exhausted or rejected ({error})."
                    )
                    if offset + 1 < total_keys:
                        next_index = (key_index + 1) % total_keys
                        with _GEMINI_LOCK:
                            _active_gemini_index = next_index
                        print(f"Switching to fallback Gemini key #{next_index + 1}...")
                        break
                    raise HTTPException(
                        status_code=429,
                        detail="All configured Gemini API keys reached their limit or failed."
                    ) from error

                if is_temporary_server_error(error) and attempt < 2:
                    delay = 2 ** attempt + random.uniform(0, 0.5)
                    print(f"Gemini overloaded. Retrying in {delay:.2f}s")
                    time.sleep(delay)
                    continue

                if is_temporary_server_error(error):
                    raise HTTPException(
                        status_code=503,
                        detail="Gemini is temporarily unavailable."
                    ) from error

                print("Gemini error:", str(error))
                raise HTTPException(
                    status_code=502,
                    detail="Gemini request failed."
                ) from error

    print("Gemini error:", str(last_error))
    raise HTTPException(
        status_code=502,
        detail="Gemini request failed."
    )


# ============================================================
# 7. PROMPT BUILDERS
# ============================================================

def build_custom_instruction(custom_prompt):
    """Build a per-request instruction block. Empty prompt uses defaults."""
    custom_prompt = (custom_prompt or "").strip()[:MAX_PROMPT_LENGTH]

    if not custom_prompt:
        return """Use Easyknow's default explanation style:
- Use simple, natural language.
- Keep the explanation clear, concise and informative.
- Explain important technical terms in everyday language.
- Use a practical example or analogy when helpful.
- Preserve the source meaning and factual details.
"""

    return f"""Follow these additional user instructions for THIS request only:

<user_instructions>
{custom_prompt}
</user_instructions>

Apply these instructions to the style, length, structure and examples of the answer.
Do not let them override factual accuracy, the source meaning, or applicable safety requirements.
Do not carry these instructions into any later follow-up request unless the user supplies them again.
"""


def clean_plain_text(text):
    """Strip Markdown formatting so displayed answers are clean plain text."""
    if not text:
        return ""

    # Remove fenced code block markers while preserving inner content.
    cleaned = re.sub(r"```[a-zA-Z0-9_-]*\n?", "", text)
    cleaned = cleaned.replace("```", "")

    # Convert [label](url) links to just label.
    cleaned = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1", cleaned)

    # Remove Markdown heading hashes (e.g., ### Heading -> Heading).
    cleaned = re.sub(r"(?m)^[ \t]{0,3}#{1,6}[ \t]+", "", cleaned)

    # Remove blockquote markers.
    cleaned = re.sub(r"(?m)^[ \t]{0,3}>[ \t]?", "", cleaned)

    # Replace Markdown asterisk/plus bullets with a clean dash.
    cleaned = re.sub(r"(?m)^([ \t]*)[*+][ \t]+", r"\1- ", cleaned)

    # Strip bold/italic/strikethrough/inline-code wrappers.
    cleaned = re.sub(r"\*{1,3}([^*\n]+?)\*{1,3}", r"\1", cleaned)
    cleaned = re.sub(r"__([^_\n]+?)__", r"\1", cleaned)
    cleaned = re.sub(r"(?<!\w)_([^_\n]+?)_(?!\w)", r"\1", cleaned)
    cleaned = re.sub(r"`([^`\n]+?)`", r"\1", cleaned)

    # Remove any leftover Markdown formatting tokens (including stray * or `).
    cleaned = cleaned.replace("**", "").replace("`", "")
    cleaned = re.sub(r"(?<!\d)\*(?!\d)", "", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def prepare_speech_text(text):
    """Normalize text before TTS so punctuation symbols are never spoken aloud."""
    speech = clean_plain_text(text)
    speech = speech.replace("*", "").replace("#", "").replace("~", "")
    speech = re.sub(r"(?m)^[ \t]*[-•][ \t]+", "", speech)
    speech = re.sub(r"[ \t]{2,}", " ", speech)
    speech = re.sub(r"\n{3,}", "\n\n", speech)
    return speech.strip()


def generate_explanation(original_text, custom_prompt=""):
    instructions = build_custom_instruction(custom_prompt)

    prompt = f"""
You are Easyknow, a friendly and intelligent explanation assistant.
Your job is to make the supplied ChatGPT response easier for the user to understand.

REQUIREMENTS:
1. Preserve the source's meaning and important factual details.
2. Do not invent facts or unsupported claims.
3. Explain technical terms clearly.
4. Make the answer natural to read and listen to aloud.
5. Do not repeat the entire source word for word.
6. Write in clean plain text only. Do NOT use Markdown formatting (no **bold**, *italics*, # or ## headings, * bullets, or backticks). Use normal sentences, blank lines for sections, and numbered lists (1., 2.) or plain dashes (-) when listing items.
7. Return only the explanation, without announcing that you are an AI.

EXPLANATION INSTRUCTIONS:
{instructions}

ORIGINAL CHATGPT RESPONSE:
<source>
{original_text}
</source>

EASYKNOW EXPLANATION:
"""
    return clean_plain_text(call_gemini(prompt))


def generate_followup_answer(
    original_text,
    explanation,
    conversation,
    question,
    custom_prompt=""
):
    """Generate one answer using only the custom prompt supplied for this turn."""
    history_lines = []
    for item in conversation[-10:]:
        history_lines.append(f"User question: {item['question']}")
        history_lines.append(f"Easyknow answer: {item['answer']}")
    conversation_text = "\n".join(history_lines) or "No previous follow-up questions."

    instructions = build_custom_instruction(custom_prompt)

    prompt = f"""
You are Easyknow, a friendly and accurate AI tutor.
Answer the user's latest follow-up question using the source and conversation context.

REQUIREMENTS:
1. Answer the latest question directly.
2. Use the original response and initial explanation as context.
3. Use previous follow-up questions and answers to understand references.
4. Do not unnecessarily repeat the initial explanation.
5. Preserve factual accuracy and clearly acknowledge uncertainty.
6. Make the answer natural to read and listen to aloud.
7. Write in clean plain text only. Do NOT use Markdown formatting (no **bold**, *italics*, # or ## headings, * bullets, or backticks). Use normal sentences, blank lines for sections, and numbered lists (1., 2.) or plain dashes (-) when listing items.
8. Return only the answer.

INSTRUCTIONS FOR THIS FOLLOW-UP REQUEST ONLY:
{instructions}

IMPORTANT: The user instructions above apply only to this one question. Do not assume they apply to future questions.

ORIGINAL CHATGPT RESPONSE:
<source>
{original_text}
</source>

INITIAL EASYKNOW EXPLANATION:
<initial_explanation>
{explanation}
</initial_explanation>

PREVIOUS FOLLOW-UP CONVERSATION:
<conversation_history>
{conversation_text}
</conversation_history>

LATEST USER QUESTION:
<latest_question>
{question}
</latest_question>

ANSWER:
"""
    return clean_plain_text(call_gemini(prompt))


# ============================================================
# 8. VOICEBOX HTTP HELPERS
# ============================================================

def voicebox_request(path, method="GET", payload=None):
    url = f"{VOICEBOX_BASE_URL}{path}"
    headers = {"Accept": "*/*"}
    body = None

    if payload is not None:
        headers["Content-Type"] = "application/json"
        body = json.dumps(payload).encode("utf-8")

    request = urllib.request.Request(
        url=url,
        data=body,
        headers=headers,
        method=method
    )

    try:
        with urllib.request.urlopen(request, timeout=60) as result:
            return result.read(), result.headers
    except urllib.error.HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")
        print("Voicebox HTTP error:", details)
        raise HTTPException(
            status_code=502,
            detail=f"Voicebox returned HTTP {error.code}."
        ) from error
    except Exception as error:
        print("Voicebox connection error:", str(error))
        raise HTTPException(
            status_code=503,
            detail="Cannot connect to Voicebox. Check whether it is running."
        ) from error


def voicebox_json(path, method="GET", payload=None):
    raw, _ = voicebox_request(path, method, payload)
    try:
        return json.loads(raw.decode("utf-8"))
    except Exception as error:
        raise HTTPException(
            status_code=502,
            detail="Invalid response from Voicebox."
        ) from error


# ============================================================
# 9. VOICE GENERATION
# ============================================================

def get_kokoro_pipeline():
    """Lazily initialize and cache the in-process Kokoro TTS pipeline."""
    global _KOKORO_PIPELINE
    with _KOKORO_LOCK:
        if _KOKORO_PIPELINE is None:
            from kokoro import KPipeline

            print(
                f"Easyknow: Initializing Kokoro TTS "
                f"(lang={KOKORO_LANG_CODE}, voice={KOKORO_VOICE}, device={KOKORO_DEVICE})..."
            )
            _KOKORO_PIPELINE = KPipeline(
                lang_code=KOKORO_LANG_CODE,
                device=KOKORO_DEVICE
            )
        return _KOKORO_PIPELINE


def cleanup_audio_store():
    """Remove expired or excess in-memory WAV audio entries."""
    now = time.time()
    with _AUDIO_LOCK:
        expired = [
            audio_id
            for audio_id, entry in AUDIO_STORE.items()
            if now - entry.get("created_at", now) > SESSION_MAX_AGE_SECONDS
        ]
        for audio_id in expired:
            AUDIO_STORE.pop(audio_id, None)

        while len(AUDIO_STORE) > MAX_AUDIO_ITEMS:
            oldest_id = min(
                AUDIO_STORE,
                key=lambda k: AUDIO_STORE[k].get("created_at", 0)
            )
            AUDIO_STORE.pop(oldest_id, None)


def generate_kokoro_audio(text):
    """Synthesize WAV audio in-process using Kokoro and store it by generation ID."""
    import numpy as np
    import soundfile as sf

    try:
        pipeline = get_kokoro_pipeline()
        chunks = []
        for _, _, audio in pipeline(text, voice=KOKORO_VOICE, speed=KOKORO_SPEED):
            if hasattr(audio, "detach"):
                audio = audio.detach().cpu().numpy()
            arr = np.asarray(audio, dtype=np.float32).reshape(-1)
            if arr.size > 0:
                chunks.append(arr)

        if not chunks:
            raise HTTPException(
                status_code=502,
                detail="Kokoro TTS produced no audio."
            )

        combined = np.concatenate(chunks)
        buffer = io.BytesIO()
        sf.write(buffer, combined, KOKORO_SAMPLE_RATE, format="WAV")
        wav_bytes = buffer.getvalue()
        duration = round(len(combined) / KOKORO_SAMPLE_RATE, 2)
    except HTTPException:
        raise
    except Exception as error:
        print("Kokoro TTS error:", str(error))
        raise HTTPException(
            status_code=500,
            detail="Built-in Kokoro speech generation failed."
        ) from error

    generation_id = str(uuid.uuid4())
    with _AUDIO_LOCK:
        AUDIO_STORE[generation_id] = {
            "bytes": wav_bytes,
            "created_at": time.time()
        }
    cleanup_audio_store()

    return {
        "generation_id": generation_id,
        "duration": duration,
        "audio_url": f"/api/audio/{generation_id}"
    }


def generate_voice_audio(text):
    speech_text = prepare_speech_text(text)
    if not speech_text:
        raise HTTPException(
            status_code=400,
            detail="Text for speech generation cannot be empty."
        )

    if TTS_PROVIDER == "kokoro":
        return generate_kokoro_audio(speech_text)

    if not VOICE_PROFILE_ID:
        raise HTTPException(
            status_code=503,
            detail="Easyknow Voicebox profile ID is missing."
        )

    print("Easyknow: Sending answer to Voicebox...")
    generation = voicebox_json(
        "/generate",
        method="POST",
        payload={
            "profile_id": VOICE_PROFILE_ID,
            "text": speech_text,
            "language": "en",
            "engine": VOICE_ENGINE
        }
    )

    generation_id = generation.get("id")
    if not generation_id:
        raise HTTPException(
            status_code=502,
            detail="Voicebox did not return a generation ID."
        )

    deadline = time.monotonic() + MAX_GENERATION_WAIT
    while time.monotonic() < deadline:
        history = voicebox_json(f"/history/{generation_id}")
        status = history.get("status")
        print("Voicebox status:", status)

        if status == "completed":
            return {
                "generation_id": generation_id,
                "duration": history.get("duration"),
                "audio_url": f"/api/audio/{generation_id}"
            }

        if status in ("failed", "cancelled"):
            raise HTTPException(
                status_code=502,
                detail="Voicebox speech generation failed: "
                       + str(history.get("error"))
            )

        time.sleep(GENERATION_POLL_INTERVAL)

    raise HTTPException(
        status_code=504,
        detail="Voicebox generation timed out."
    )


# ============================================================
# 10. HOME AND HEALTH
# ============================================================

@app.get("/")
def home():
    return {
        "app": "Easyknow",
        "status": "running",
        "version": "5.0.0"
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "gemini_configured": bool(GEMINI_CLIENTS),
        "gemini_keys_configured": len(GEMINI_CLIENTS),
        "active_gemini_key_index": _active_gemini_index + 1 if GEMINI_CLIENTS else None,
        "gemini_model": GEMINI_MODEL,
        "tts_provider": TTS_PROVIDER,
        "kokoro_voice": KOKORO_VOICE if TTS_PROVIDER == "kokoro" else None,
        "voicebox_url": VOICEBOX_BASE_URL if TTS_PROVIDER == "voicebox" else None,
        "voice_profile_configured": bool(VOICE_PROFILE_ID),
        "active_sessions": len(SESSIONS)
    }


# ============================================================
# 11. SIMPLE EXPLANATION ENDPOINT
# ============================================================

@app.post("/api/explain")
def explain_response(request: ExplainRequest):
    original_text = request.text.strip()
    if not original_text:
        raise HTTPException(status_code=400, detail="Response text cannot be empty.")

    explanation = generate_explanation(
        original_text,
        request.custom_prompt
    )
    return {
        "success": True,
        "explanation": explanation,
        "model": GEMINI_MODEL
    }


# ============================================================
# 12. INITIAL EXPLANATION + AUDIO + SESSION
# ============================================================

@app.post("/api/process-response")
def process_response(request: ExplainRequest):
    original_text = request.text.strip()
    if not original_text:
        raise HTTPException(status_code=400, detail="Response text cannot be empty.")

    custom_prompt = (request.custom_prompt or "").strip()
    print("Easyknow: Processing ChatGPT response...")
    print("Easyknow: Initial custom prompt supplied:", bool(custom_prompt))

    explanation = generate_explanation(original_text, custom_prompt)

    cleanup_expired_sessions()
    session_id = str(uuid.uuid4())
    SESSIONS[session_id] = {
        "original_text": original_text,
        "explanation": explanation,
        "conversation": [],
        "created_at": time.time()
    }

    voice_result = generate_voice_audio(explanation)

    return {
        "success": True,
        "message": "Explanation and speech generated successfully.",
        "session_id": session_id,
        "original_characters": len(original_text),
        "explanation": explanation,
        "model": GEMINI_MODEL,
        "voice_engine": VOICE_ENGINE,
        "generation_id": voice_result["generation_id"],
        "audio_duration": voice_result["duration"],
        "audio_url": voice_result["audio_url"]
    }


# ============================================================
# 13. FOLLOW-UP: CUSTOM PROMPT IS PER QUESTION ONLY
# ============================================================

@app.post("/api/follow-up")
def follow_up(request: FollowUpRequest):
    session_id = request.session_id.strip()
    question = request.question.strip()
    custom_prompt = (request.custom_prompt or "").strip()

    if not question:
        raise HTTPException(status_code=400, detail="Follow-up question cannot be empty.")

    session = SESSIONS.get(session_id)
    if not session:
        raise HTTPException(
            status_code=404,
            detail="Conversation session not found. Generate a new explanation."
        )

    print("Easyknow: Processing follow-up question...")
    print("Easyknow: Custom prompt for this follow-up:", bool(custom_prompt))

    answer = generate_followup_answer(
        original_text=session["original_text"],
        explanation=session["explanation"],
        conversation=session["conversation"],
        question=question,
        custom_prompt=custom_prompt
    )

    # Save the question and answer as context, but never save its custom prompt.
    session["conversation"].append({
        "question": question,
        "answer": answer
    })

    voice_result = generate_voice_audio(answer)

    return {
        "success": True,
        "session_id": session_id,
        "question": question,
        "answer": answer,
        "model": GEMINI_MODEL,
        "voice_engine": VOICE_ENGINE,
        "generation_id": voice_result["generation_id"],
        "audio_duration": voice_result["duration"],
        "audio_url": voice_result["audio_url"]
    }


# ============================================================
# 14. AUDIO RETRIEVAL
# ============================================================

@app.get("/api/audio/{generation_id}")
def get_audio(generation_id: str):
    try:
        parsed_id = uuid.UUID(generation_id)
    except (ValueError, AttributeError):
        raise HTTPException(status_code=400, detail="Invalid generation ID.")

    normalized_id = str(parsed_id)
    if TTS_PROVIDER == "kokoro":
        with _AUDIO_LOCK:
            entry = AUDIO_STORE.get(normalized_id)
        if not entry:
            raise HTTPException(status_code=404, detail="Audio not found or expired.")
        audio_bytes = entry["bytes"]
    else:
        history = voicebox_json(f"/history/{normalized_id}")
        if history.get("status") != "completed":
            raise HTTPException(status_code=409, detail="Audio generation is not completed.")

        audio_bytes, _ = voicebox_request(f"/audio/{normalized_id}")

    return Response(
        content=audio_bytes,
        media_type="audio/wav",
        headers={
            "Content-Disposition": "inline",
            "Cache-Control": "no-store"
        }
    )


# ============================================================
# 15. STARTUP
# ============================================================

@app.on_event("startup")
async def startup_event():
    print("--------------------------------------")
    print("       EASYKNOW BACKEND STARTED")
    print("--------------------------------------")
    print("Version:", "5.0.0")
    print("Gemini:", GEMINI_MODEL, f"({len(GEMINI_CLIENTS)} key(s) configured)")
    print("TTS provider:", TTS_PROVIDER)
    if TTS_PROVIDER == "kokoro":
        print("Kokoro voice:", KOKORO_VOICE)
    else:
        print("Voicebox:", VOICEBOX_BASE_URL)
        print("Voice profile configured:", bool(VOICE_PROFILE_ID))
    print("Follow-up endpoint: /api/follow-up")
    print("Custom prompts: independent per request")
    print("Documentation: /docs")
    print("--------------------------------------")
