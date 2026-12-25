"""Calls to Sarvam: chat (story + translation), text to speech, speech to text."""
import base64
import json
import re
import sys
import urllib.error
import urllib.request

from . import config as C
from .tags import sanitize


class ApiError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def _need_key():
    if not C.KEY:
        raise ApiError("SARVAM_API_KEY is missing. Add it to the .env file.", 400)


def post(path, payload):
    _need_key()
    req = urllib.request.Request(
        C.API + path, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "api-subscription-key": C.KEY,
                 "Authorization": "Bearer " + C.KEY}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raise ApiError(f"Sarvam API error {e.code}: {e.read().decode('utf-8', 'replace')[:300]}", e.code)
    except urllib.error.URLError as e:
        raise ApiError(f"Could not reach Sarvam: {e.reason}")


def chat(system, user, temperature=0.7):
    data = post("/v1/chat/completions", {
        "model": C.CHAT_MODEL, "temperature": temperature,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
    text = data["choices"][0]["message"]["content"] or ""
    return re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()


TAG_RULES = (
    "This will be performed by an expressive voice. Direct it with tags written in English:\n"
    "- Emotion tags go at the very START of a sentence: <happy> <sad> <angry> <fear> <confused> <whisper> <shout>\n"
    "- Sound tags go where the sound is heard: [LAUGH] [CRY] [SIGH] [COUGH]\n"
    "Use at most one emotion tag per sentence, tag only the 5 to 8 most important sentences, "
    "use sound tags sparingly, never write any other tags.")


def make_story(topic, language, tone, cast=False):
    name = C.LANGUAGES.get(language, "English")
    form = ("Write it as a SCRIPT with a narrator and 2 characters. Every line starts with a speaker label "
            "in English letters, like `Narrator: ...` or `Mira: ...`. Keep dialogue short and alive."
            if cast else "Write it as 3 short paragraphs of spoken-style prose.")
    prompt = (f"Write a short, vivid, emotionally rich story about: {topic}\n"
              f"Write ONLY in {name}, in its native script (speaker labels stay in English letters). Tone: {tone}.\n"
              f"About 130 to 180 words. {form}\n{TAG_RULES}\n"
              "Plain text, no title, no markdown, no emojis, no notes.")
    return sanitize(chat("You are a master storyteller who writes beautiful read-aloud prose.", prompt, 0.8))


def translate(text, target):
    name = C.LANGUAGES.get(target, "English")
    prompt = (f"Translate this story into {name} (native script). Keep the meaning, rhythm and emotion.\n"
              "Keep EVERY tag exactly as written, in English and in the same position: "
              "<happy> <sad> <angry> <fear> <confused> <whisper> <shout> [LAUGH] [CRY] [SIGH] [COUGH]. "
              "Keep speaker labels like `Narrator:` and `Mira:` unchanged. Return only the translation.\n\n" + text)
    return sanitize(chat("You are an expert literary translator for Indian languages.", prompt, 0.3))


def _sdk():
    _need_key()
    try:
        from sarvamai import SarvamAI
    except ImportError:
        raise ApiError("The sarvamai SDK is not installed. See README step 2.", 500)
    return SarvamAI(api_subscription_key=C.KEY, timeout=90)


def tts_one(text, language, voice, pace):
    if not C.TTS_MODEL:
        raise ApiError("TTS_MODEL is not set in .env (copy it from your private guide).", 400)
    client = _sdk()
    try:
        resp = client.text_to_speech.convert(text=text, language_code=language, model=C.TTS_MODEL,
                                             speaker=voice, pace=pace)
    except Exception as e:
        msg = str(e)
        if "422" in msg:
            msg += "  (This model may not be enabled for your account yet. Ask Sarvam on Discord.)"
        raise ApiError(f"Narration failed: {msg[:400]}")
    audios = getattr(resp, "audios", None) or (resp.get("audios") if isinstance(resp, dict) else None)
    if not audios:
        raise ApiError("Sarvam returned no audio.")
    if getattr(resp, "warnings", None):
        sys.stderr.write(f"  tts warnings: {resp.warnings}\n")
    return audios[0]


def transcribe(audio_b64, mime, language):
    client = _sdk()
    data = base64.b64decode(audio_b64)
    ext = "webm" if "webm" in mime else "ogg" if "ogg" in mime else "wav" if "wav" in mime else "mp3"
    try:
        resp = client.speech_to_text.transcribe(
            file=(f"idea.{ext}", data, mime.split(";")[0] or "audio/webm"),
            model=C.STT_MODEL, language_code=language)
    except Exception as e:
        raise ApiError(f"Could not transcribe: {str(e)[:300]}")
    return (getattr(resp, "transcript", "") or "").strip()
