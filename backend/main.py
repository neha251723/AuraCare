import json
import logging
import os
import re
import threading
import time
import urllib.error
import urllib.request
from collections import defaultdict, deque
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv()

logger = logging.getLogger("auracare")
logging.basicConfig(level=logging.INFO)

app = FastAPI(
    title="AuraCare API",
    description="Educational women's wellness companion API. Not a medical service.",
    version="1.1.0",
)

# --- CORS -------------------------------------------------------------------
# Browsers send the Origin header WITHOUT a trailing slash, so a value such as
# "https://my-app.vercel.app/" in FRONTEND_ORIGIN would never match. Normalise it.
origin = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173").strip()
allowed_origins = [item.strip().rstrip("/") for item in origin.split(",") if item.strip()]
if "http://localhost:5173" in allowed_origins and "http://127.0.0.1:5173" not in allowed_origins:
    allowed_origins.append("http://127.0.0.1:5173")

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)

# --- Models -----------------------------------------------------------------
TOPICS = {"general", "periods", "mental", "physical", "education"}


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=3000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=3000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=12)
    topic: str = Field(default="general", max_length=40)


class ChatResponse(BaseModel):
    reply: str
    mode: Literal["ai", "demo", "safety"]
    disclaimer: str = "General information only — not a diagnosis or a substitute for professional care."


# --- Simple in-memory rate limiter (per client IP) ----------------------------
RATE_LIMIT = int(os.getenv("RATE_LIMIT_PER_MINUTE", "20"))
_hits: dict[str, deque] = defaultdict(deque)
_hits_lock = threading.Lock()


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def rate_limited(key: str, now: float | None = None) -> bool:
    """Return True if this key has exceeded RATE_LIMIT requests in the last 60s."""
    if RATE_LIMIT <= 0:
        return False
    now = time.monotonic() if now is None else now
    with _hits_lock:
        window = _hits[key]
        while window and now - window[0] > 60:
            window.popleft()
        if len(window) >= RATE_LIMIT:
            return True
        window.append(now)
        # Opportunistic cleanup so the dict can't grow without bound.
        if len(_hits) > 5000:
            for stale in [k for k, v in _hits.items() if not v or now - v[-1] > 60]:
                _hits.pop(stale, None)
    return False


# --- Safety -----------------------------------------------------------------
# Conservative safety net, not a complete triage tool.
URGENT_PATTERNS = [
    r"\b(can'?t|cannot|can not|unable to) breathe\b", r"\btrouble breathing\b",
    r"\bshort(ness)? of breath\b", r"\bchest pain\b",
    r"\bfaint(ed|ing)?\b", r"\bpassed out\b", r"\bunconscious\b", r"\bseizure\b",
    r"\b(severe|heavy|excessive)(ly)? bleeding\b", r"\bsoaking\b.{0,30}\bpads?\b",
    r"\bsoaked\b.{0,30}\bpads?\b", r"\bbleeding\b.{0,40}\bpregnan", r"\bpregnan.{0,40}\bbleeding\b",
    r"\bsevere (abdominal|stomach|pelvic) pain\b", r"\bworst pain\b",
    r"\bself[- ]?harm\b", r"\b(hurt|harm|kill) myself\b", r"\bend (my life|it all)\b",
    r"\bsuicid(al|e)\b", r"\bdon'?t want to (live|be alive)\b", r"\bwant to die\b",
    r"\boverdos(e|ed|ing)\b", r"\b(being|got) (abused|raped|assaulted)\b", r"\bin danger\b",
]
_URGENT_RE = [re.compile(p) for p in URGENT_PATTERNS]


def normalise(text: str) -> str:
    """Lower-case and convert curly apostrophes so "can’t" matches "can't"."""
    return text.lower().replace("’", "'").replace("‘", "'")


def is_urgent(message: str) -> bool:
    text = normalise(message)
    return any(rx.search(text) for rx in _URGENT_RE)


def safety_reply() -> str:
    return (
        "I'm concerned that this may need urgent, in-person support. Please contact "
        "your local emergency number now (for example 112, 911 or 999, depending on "
        "where you are) or go to the nearest emergency department. If possible, tell a "
        "trusted person nearby and ask them to stay with you while you get help.\n\n"
        "If you're having thoughts of harming yourself, you don't have to face them alone: "
        "please reach out to emergency services, a local crisis line, or someone you trust "
        "right now. I can't assess an emergency safely through chat, but I'm glad you told me."
    )


# --- Demo (no API key / AI unavailable) ---------------------------------------
def _has(text: str, words: list[str]) -> bool:
    return any(re.search(rf"\b{re.escape(w)}", text) for w in words)


def demo_reply(message: str, topic: str) -> str:
    text = normalise(message)

    if _has(text, ["hi", "hello", "hey"]) and len(text.split()) <= 4:
        return (
            "Hello, and welcome. You can ask about periods and cycle changes, physical "
            "symptoms, stress and mood, or general body basics. What's on your mind today?"
        )

    if _has(text, ["period", "menstrua", "cycle", "late", "missed", "cramp", "bleeding", "pms", "spotting"]):
        return (
            "Periods and menstrual cycles can vary, and a change can have several causes, "
            "such as stress, sleep, weight changes, hormones or pregnancy. It may help to note "
            "when your last period started, whether this change is new, and any other symptoms. "
            "If a period is repeatedly irregular, unusually painful, very heavy, or worrying you, "
            "arrange a conversation with a healthcare professional. If pregnancy is possible, a "
            "clinician or pharmacist can explain appropriate testing and next steps.\n\n"
            "What part of the change is worrying you most?"
        )

    if _has(text, ["anxi", "stress", "sad", "overwhelm", "mental", "mood", "depress", "lonely", "cry", "worried"]):
        return (
            "I'm sorry things feel difficult right now. You deserve support, and you don't "
            "have to figure everything out at once. If you can, consider telling someone you "
            "trust and taking one small, manageable step, such as a few slow breaths, a short "
            "walk, or writing down what's been weighing on you. If these feelings are persistent "
            "or affecting daily life, a qualified mental-health professional can help.\n\n"
            "Would you like to tell me a bit about what has been happening?"
        )

    if _has(text, ["itch", "discharge", "odor", "odour", "pain", "burning", "symptom", "fever", "rash", "infection", "uti"]):
        return (
            "There can be different reasons for physical symptoms, and chat can't reliably "
            "tell which one applies. Avoid self-treating with leftover or someone else's "
            "medication. A healthcare professional can assess the symptom and advise you. "
            "If symptoms are severe, rapidly worsening, or come with fever or feeling very "
            "unwell, seek prompt medical care.\n\nWhen did you first notice it?"
        )

    if _has(text, ["sleep", "diet", "nutrition", "iron", "exercise", "hormone", "pcos", "pregnan", "contracept", "menopaus"]):
        return (
            "That's a good topic to learn about. In general, sleep, balanced nutrition, "
            "movement and stress management all influence how people feel across their cycle, "
            "but what's right varies a lot from person to person. For anything specific to you "
            "(medications, contraception, suspected conditions) a clinician can give personal advice.\n\n"
            "What would you most like to understand?"
        )

    hints = {
        "periods": "I can talk through cycle changes, cramps and what's usually considered typical.",
        "mental": "I can share general ideas for coping with stress and low mood.",
        "physical": "I can explain general information about symptoms and when to seek care.",
        "education": "I can explain women's health basics in plain language.",
    }
    lead = hints.get(topic, "You can talk about periods, cycle changes, physical symptoms, stress or mood.")
    return (
        f"{lead} I share general education only, so I can't diagnose or prescribe, and a "
        "clinician is the right person for personal medical advice.\n\n"
        "Could you tell me a little more about what's concerning you?"
    )


# --- Gemini -----------------------------------------------------------------
SYSTEM_PROMPT = """
You are AuraCare, a calm, respectful women's wellness education assistant.
Your role is supportive general education only, never diagnosis or treatment.

Safety rules:
- Never claim to diagnose, rule out, or identify a disease from chat.
- Never prescribe medicines, dosages, supplements, or tell users to stop prescribed care.
- Do not present uncertain health information as certain. Explain that symptoms can have
  multiple causes and encourage an appropriately qualified clinician for personal advice.
- For severe, rapidly worsening, or potentially emergency symptoms, advise local emergency
  services or an emergency department now. Encourage involving a trusted nearby person.
- For thoughts of self-harm or immediate danger, respond compassionately and direct the user
  to emergency services and a trusted person immediately. Do not provide methods or details.
- Do not shame users about periods, sexual/reproductive health, body size, or mental health.
- Ask only relevant, non-identifying follow-up questions. Do not request full name, address,
  phone number, exact date of birth, or identifying medical records.
- If the user may be a minor, encourage support from a trusted adult and qualified clinician
  when appropriate. Do not assume age.
- Keep answers concise, plain-language, non-graphic, and clear about limitations.
- Do not say AuraCare replaces a gynaecologist, doctor, therapist, or emergency service.
"""


def build_contents(message: str, history: list[ChatMessage], topic: str) -> list[dict]:
    """Build a Gemini `contents` list.

    Gemini requires the conversation to start with a user turn and to alternate
    user/model. The UI's greeting is an assistant message at index 0, which used to
    cause a 400 error on every request, so leading assistant turns are dropped and
    consecutive same-role turns are merged.
    """
    turns: list[tuple[str, str]] = []
    for item in history[-10:]:
        role = "user" if item.role == "user" else "model"
        text = item.content[:3000]
        if not turns and role == "model":
            continue
        if turns and turns[-1][0] == role:
            turns[-1] = (role, turns[-1][1] + "\n" + text)
        else:
            turns.append((role, text))

    final = message if topic == "general" else f"(Topic: {topic})\n{message}"
    if turns and turns[-1][0] == "user":
        turns[-1] = ("user", turns[-1][1] + "\n" + final)
    else:
        turns.append(("user", final))

    return [{"role": role, "parts": [{"text": text}]} for role, text in turns]


def ask_gemini(message: str, history: list[ChatMessage], topic: str) -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
    if not api_key:
        raise RuntimeError("Gemini API key is not configured")

    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": build_contents(message, history, topic),
        "generationConfig": {"temperature": 0.35, "maxOutputTokens": 800},
    }
    # Send the key as a header, not in the URL, so it can't leak into request logs.
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=25) as response:
        data = json.loads(response.read().decode("utf-8"))

    candidates = data.get("candidates", [])
    if not candidates:
        raise RuntimeError("The AI service returned no response")
    parts = candidates[0].get("content", {}).get("parts", [])
    answer = "\n".join(part.get("text", "") for part in parts if not part.get("thought")).strip()
    if not answer:
        raise RuntimeError("The AI service returned an empty response")
    return answer[:5000]


# --- Routes -----------------------------------------------------------------
@app.get("/")
def root():
    return {"name": "AuraCare API", "status": "running", "docs": "/docs"}


@app.get("/api/health")
def health():
    return {"status": "ok", "ai_configured": bool(os.getenv("GEMINI_API_KEY", "").strip())}


@app.post("/api/chat", response_model=ChatResponse)
def chat(payload: ChatRequest, request: Request):
    message = payload.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Please enter a message.")

    # Safety check first and never rate-limited: an urgent message must always get an answer.
    if is_urgent(message):
        return ChatResponse(reply=safety_reply(), mode="safety")

    if rate_limited(client_ip(request)):
        raise HTTPException(status_code=429, detail="You're sending messages quickly. Please wait a moment and try again.")

    topic = payload.topic if payload.topic in TOPICS else "general"

    try:
        answer = ask_gemini(message, payload.history, topic)
        return ChatResponse(reply=answer, mode="ai")
    except RuntimeError as exc:
        # Includes "key not configured": expected in demo mode.
        logger.info("Falling back to demo mode: %s", exc)
    except urllib.error.HTTPError as exc:
        logger.warning("Gemini HTTP error %s", exc.code)  # never log the key or body
    except Exception as exc:  # network errors, timeouts, bad JSON ...
        logger.warning("Gemini call failed: %s", type(exc).__name__)
    # Avoid exposing provider details, credentials, or raw exceptions to users.
    return ChatResponse(reply=demo_reply(message, topic), mode="demo")
