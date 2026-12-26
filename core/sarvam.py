"""Calls to Sarvam: chat (story + translation), text to speech, speech to text."""
import base64
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor

from . import config as C
from .tags import EMO_RE, LABEL_RE, SND_RE, sanitize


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


def chat(system, user, temperature=0.7, model=None):
    model = model or C.CHAT_MODEL
    # Sarvam 105B uses /v1; Token Factory open-weight models use the OpenAI-compatible /v2
    path = "/v1/chat/completions" if model.startswith("sarvam-105b") else "/v2/chat/completions"
    data = post(path, {
        "model": model, "temperature": temperature,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
    text = data["choices"][0]["message"]["content"] or ""
    return re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()


TAG_RULES = (
    "This will be performed by an expressive voice. Direct it with tags written in English:\n"
    "- Emotion tags go at the very START of a sentence: <happy> <sad> <angry> <fear> <confused> <whisper> <shout>\n"
    "- Sound tags go where the sound is heard: [LAUGH] [CRY] [SIGH] [COUGH]\n"
    "Use at most one emotion tag per sentence, tag only the 5 to 8 most important sentences, "
    "use sound tags sparingly, never write any other tags.")


def writer_model(key):
    return C.WRITERS.get(key, C.WRITERS["sarvam"])[1]


def make_story(topic, language, tone, cast=False, writer="sarvam"):
    name = C.LANGUAGES.get(language, "English")
    form = ("Write it as a SCRIPT with a narrator and 2 characters. Every line starts with a speaker label "
            "in English letters, like `Narrator: ...` or `Mira: ...`. Keep dialogue short and alive."
            if cast else "Write it as 3 short paragraphs of spoken-style prose.")
    prompt = (f"Write a short, vivid, emotionally rich story about: {topic}\n"
              f"Write ONLY in {name}, in its native script (speaker labels stay in English letters). Tone: {tone}.\n"
              f"About 130 to 180 words. {form}\n{TAG_RULES}\n"
              "Plain text, no title, no markdown, no emojis, no notes.")
    return sanitize(chat("You are a master storyteller who writes beautiful read-aloud prose.", prompt, 0.8,
                         model=writer_model(writer)))


def translate(text, target):
    name = C.LANGUAGES.get(target, "English")
    prompt = (f"Translate this story into {name} (native script). Keep the meaning, rhythm and emotion.\n"
              "Keep EVERY tag exactly as written, in English and in the same position: "
              "<happy> <sad> <angry> <fear> <confused> <whisper> <shout> [LAUGH] [CRY] [SIGH] [COUGH]. "
              "Keep speaker labels like `Narrator:` and `Mira:` unchanged. Return only the translation.\n\n" + text)
    return sanitize(chat("You are an expert literary translator for Indian languages.", prompt, 0.3))


_TAG_SPLIT = re.compile(r"(</?(?:%s)>|\[(?:%s)\])" % (EMO_RE, SND_RE))


def mayura(text, source, target):
    """One call to Sarvam Translate (Mayura)."""
    client = _sdk()
    try:
        r = client.text.translate(input=text, source_language_code=source or "auto",
                                  target_language_code=target, model=C.TRANSLATE_MODEL)
    except Exception as e:
        raise ApiError(f"Translate failed: {str(e)[:300]}")
    out = getattr(r, "translated_text", None) or (r.get("translated_text") if isinstance(r, dict) else None)
    if not out:
        raise ApiError("Translate returned no text.")
    return out


def translate_script(text, target, source="auto", fn=None):
    """Translate a script with Sarvam Translate, keeping speaker labels and every
    direction tag exactly in place: only the plain words are sent to the model."""
    fn = fn or (lambda seg: mayura(seg, source, target))
    jobs, lines = [], []
    for line in sanitize(text).splitlines():
        m = LABEL_RE.match(line)
        label, body = (m.group(1) + ": ", m.group(2)) if m and not line.lstrip().startswith(("<", "[")) else ("", line)
        pieces = []
        for tok in _TAG_SPLIT.split(body):
            if tok and not _TAG_SPLIT.fullmatch(tok) and re.search(r"\w", tok):
                lead = tok[:len(tok) - len(tok.lstrip())]
                trail = tok[len(tok.rstrip()):]
                core = tok.strip()
                for i in range(0, len(core), 900):   # Mayura accepts up to 1000 characters
                    jobs.append(core[i:i + 900])
                pieces.append(("text", lead, len(range(0, len(core), 900)), trail))
            else:
                pieces.append(("tag", tok))
        lines.append((label, pieces))
    if len(jobs) > 60:
        raise ApiError("This script is too long to translate. Please shorten it.", 400)
    with ThreadPoolExecutor(max_workers=4) as ex:
        results = list(ex.map(fn, jobs))
    it, out = iter(results), []
    for label, pieces in lines:
        row = label
        for pc in pieces:
            if pc[0] == "tag":
                row += pc[1]
            else:
                row += pc[1] + " ".join(next(it) for _ in range(pc[2])).strip() + pc[3]
        out.append(row)
    return sanitize("\n".join(out))


TERMINAL = {"completed", "partially_completed", "failed", "rejected"}


def parse_document(data, filename, mime, language):
    """Sarvam Document AI (Sarvam Vision): PDF or image -> Markdown text."""
    client = _sdk()
    try:
        job = client.doc_ai.parse(file=[(filename, io.BytesIO(data), mime)], language=language,
                                  output_format="md", content_type="printed")
        deadline = time.time() + 100
        while True:
            st = client.doc_ai.get_status(job_id=job.job_id)
            if st.status in TERMINAL:
                break
            if time.time() > deadline:
                raise ApiError("Reading the document took too long. Try a shorter file.", 504)
            time.sleep(3)
        if st.status not in ("completed", "partially_completed"):
            raise ApiError(f"Document AI could not read this file (status: {st.status}).", 422)
        dl = client.doc_ai.get_download_url(job_id=job.job_id)
        with urllib.request.urlopen(dl.url, timeout=60) as r:
            blob = r.read()
    except ApiError:
        raise
    except Exception as e:
        raise ApiError(f"Document AI failed: {str(e)[:300]}")
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        texts = [z.read(n).decode("utf-8", "replace") for n in sorted(z.namelist()) if n.lower().endswith(".md")]
    text = "\n".join(texts)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", text)          # markdown images
    text = re.sub(r"<[^>]+>", " ", text)                          # html
    text = re.sub(r"[|#>*_`~-]{1,}", " ", text)                   # markdown symbols and tables
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) < 20:
        raise ApiError("No readable text was found in this document.", 422)
    return text


def document_to_script(doc_text, language, cast=False, writer="sarvam"):
    name = C.LANGUAGES.get(language, "English")
    form = ("Write it as a SCRIPT with a Narrator and 1 or 2 characters who react to it. Every line starts with a "
            "speaker label in English letters, like `Narrator: ...` or `Mira: ...`."
            if cast else "Write it as 3 short paragraphs of spoken-style prose.")
    prompt = (f"Turn this document into a short, engaging read-aloud performance of about 150 to 220 words. "
              f"Keep the real facts and key ideas accurate; do not invent facts. Write ONLY in {name}, in its native "
              f"script (speaker labels stay in English letters). {form}\n{TAG_RULES}\n"
              "Plain text, no title, no markdown, no emojis.\n\nDOCUMENT:\n" + doc_text[:6000])
    return sanitize(chat("You are a gifted audio narrator who turns documents into clear, lively scripts.",
                         prompt, 0.5, model=writer_model(writer)))


def _sdk():
    _need_key()
    try:
        from sarvamai import SarvamAI
    except ImportError:
        raise ApiError("The sarvamai SDK is not installed. See README step 2.", 500)
    return SarvamAI(api_subscription_key=C.KEY, timeout=90)


CLONE_RE = re.compile(r"^svc-[A-Za-z0-9_-]{4,80}$")


def is_clone(voice):
    return bool(CLONE_RE.match(str(voice or "")))


def create_clone(wav_bytes, name, language):
    """Sarvam Content Studio voice cloning: a ~10-15 s reference clip becomes a reusable voice."""
    client = _sdk()
    try:
        created = client.voice_cloning.create_voice(file=("reference.wav", io.BytesIO(wav_bytes), "audio/wav"),
                                                    name=name, language=language)
        vid = created.data.voice_id
    except Exception as e:
        raise ApiError(f"Could not clone this voice: {str(e)[:300]}")
    if not is_clone(vid):
        raise ApiError("Voice cloning returned an unexpected voice id.")
    return vid


def clone_tts(text, language, voice_id):
    text = re.sub(r"<[^>]*>|\[[A-Z]+\]", " ", text)    # cloned voices read plain words, no direction tags
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        raise ApiError("Nothing to read.", 400)
    client = _sdk()
    try:
        r = client.voice_cloning.convert(voice_id=voice_id, text=text, language_code=language)
    except Exception as e:
        raise ApiError(f"Your cloned voice failed: {str(e)[:300]}")
    audio = getattr(r, "audio_b64", None) or getattr(r, "audio", None)
    if isinstance(audio, (bytes, bytearray)):
        audio = base64.b64encode(audio).decode()
    if not audio:
        raise ApiError("Sarvam returned no audio.")
    return audio


def tts_one(text, language, voice, pace):
    if is_clone(voice):
        return clone_tts(text, language, voice)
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
    mt = mime.split(";")[0] or "audio/webm"
    try:  # Sarvam Dictate gives clean text (no fillers); plain speech-to-text is the safety net
        r = client.dictate.transcribe(file=(f"idea.{ext}", data, mt), language_code=language)
        text = (getattr(r, "text", "") or getattr(r, "transcript", "") or "").strip()
        if text:
            return text
    except Exception as e:
        print("Dictate unavailable, using speech to text:", str(e)[:120], file=sys.stderr)
    try:
        resp = client.speech_to_text.transcribe(
            file=(f"idea.{ext}", data, mt),
            model=C.STT_MODEL, language_code=language)
    except Exception as e:
        raise ApiError(f"Could not transcribe: {str(e)[:300]}")
    return (getattr(resp, "transcript", "") or "").strip()


MOODS = {"joyful": "Happy, playful, funny", "calm": "Gentle, soothing, bedtime", "tense": "Scary, suspenseful, dark",
         "sad": "Sorrowful, emotional", "inspiring": "Epic, brave, uplifting"}


def analyze_story(text):
    """Sarvam Prism (Decisions API): typed questions about the story, with probabilities."""
    plain = re.sub(r"<[^>]*>|\[[A-Z]+\]", " ", text)
    plain = re.sub(r"\s+", " ", plain).strip()[:6000]
    if not plain:
        raise ApiError("There is no story to check.", 400)
    client = _sdk()
    try:
        r = client.decisions.create(
            model="sarvam-prism", state=plain,
            questions={
                "kids": {"type": "noul", "instructions": "Is this story suitable for young children to hear at bedtime?"},
                "mood": {"type": "choice", "instructions": "What is the main mood of this story?", "criteria": MOODS},
                "intensity": {"type": "score", "instructions": "How intense or dramatic is this story?",
                              "criteria": ["very gentle", "mild", "moderate", "strong", "very intense"]},
            })
        a = r.answers
        probs = dict(a["mood"].probabilities)
        return {"kidSafe": round(float(a["kids"].noul), 3), "mood": a["mood"].choice,
                "moodProb": round(float(probs.get(a["mood"].choice, 0)), 3),
                "intensity": round(float(a["intensity"].score), 2)}
    except ApiError:
        raise
    except Exception as e:
        raise ApiError(f"Story check failed: {str(e)[:300]}")
