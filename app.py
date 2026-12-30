"""Katha - stories, performed. Run: python app.py  ->  http://localhost:8000"""
import base64
import json
import re
import sys
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from core import config as C
from core import agent, limits
from core.sarvam import (ApiError, analyze_story, create_clone, is_clone, document_to_script, make_story, parse_document, transcribe, translate,
                         translate_script, tts_one)
from core.tags import EMOTIONS, SOUNDS, split_script

STATIC = C.ROOT / "static"
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
         ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png"}


def assign_voices(parts, language, narrator_voice):
    """Narrator uses the chosen voice; each other character gets its own voice."""
    pool = [v[0] for v in C.voices_for(language) if v[0] != narrator_voice]
    cast = {"Narrator": narrator_voice}
    for p in parts:
        who = p["speaker"]
        if who not in cast:
            cast[who] = pool[(len(cast) - 1) % len(pool)] if pool else narrator_voice
        p["voice"] = cast[who]
    return cast


DOC_TYPES = {"application/pdf", "image/png", "image/jpeg"}
RUNTIME = "https://apps.sarvam.ai/api/app-runtime/"


def _writer(body):
    w = str(body.get("writer", "sarvam"))
    return w if w in C.WRITERS else "sarvam"


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write("  " + fmt % args + "\n")

    head_only = False

    def _send(self, status, body, ctype):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if not self.head_only:
            self.wfile.write(body)

    def _ip(self):
        if C.BEHIND_PROXY:
            fwd = self.headers.get("X-Forwarded-For", "")
            if fwd:
                return fwd.split(",")[0].strip()
        return self.client_address[0]

    def _json(self, obj, status=200):
        self._send(status, json.dumps(obj).encode("utf-8"), "application/json; charset=utf-8")


    def _proxy(self, method):
        """Sarvam Voice Agents widget helper. The browser asks us for a session; we add the key here,
        on the server, so it never reaches the page. Only this one agent is reachable."""
        if not agent.configured():
            return self._json({"error": "The voice agent is not set up on this server."}, 503)
        rest, _, query = self.path[len("/api/sarvam/"):].partition("?")
        allowed = f"orgs/{C.ORG_ID}/workspaces/{C.WORKSPACE_ID}/apps/{C.APP_ID}/"
        if ".." in rest or "//" in rest or not rest.startswith(allowed):
            return self._json({"error": "Not allowed."}, 403)
        msg = limits.check(self._ip(), "/api/sarvam")
        if msg:
            return self._json({"error": msg}, 429)
        data = None
        if method == "POST":
            n = int(self.headers.get("Content-Length", 0))
            if n > 100_000:
                return self._json({"error": "Request too large."}, 413)
            data = self.rfile.read(n)
        req = urllib.request.Request(RUNTIME + rest + ("?" + query if query else ""), data=data, method=method,
                                     headers={"X-API-Key": C.AGENT_KEY or C.KEY, "Accept": "application/json",
                                              "Content-Type": self.headers.get("Content-Type", "application/json")})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                status, body, ctype = r.status, r.read(), r.headers.get("Content-Type", "application/json")
        except urllib.error.HTTPError as e:
            status, body, ctype = e.code, e.read(), e.headers.get("Content-Type", "application/json")
        except Exception:
            return self._json({"error": "Could not reach the voice agent service."}, 502)
        self._send(status, body, ctype)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path.startswith("/api/sarvam/"):
            return self._json({"error": "Not allowed."}, 405) if self.head_only else self._proxy("GET")
        if path == "/api/config":
            return self._json({
                "languages": C.LANGUAGES, "native": C.NATIVE,
                "voices": [{"id": v[0], "name": v[1], "style": v[2], "lang": v[3]} for v in C.VOICES],
                "emotions": EMOTIONS, "sounds": SOUNDS,
                "writers": {k: v[0] for k, v in C.WRITERS.items()},
                "agentSet": agent.configured(),
                "agent": {"appId": C.APP_ID, "orgId": C.ORG_ID, "workspaceId": C.WORKSPACE_ID} if agent.configured() else None,
                "keySet": bool(C.KEY), "ttsSet": bool(C.TTS_MODEL)})
        f = (STATIC / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
        if STATIC.resolve() not in f.parents or not f.is_file():
            return self._send(404, b"Not found", "text/plain")
        self._send(200, f.read_bytes(), TYPES.get(f.suffix, "application/octet-stream"))

    def do_HEAD(self):  # hosting platforms use HEAD for health checks
        self.head_only = True
        self.do_GET()

    def do_POST(self):
        if self.path.startswith("/api/sarvam/"):
            return self._proxy("POST")
        try:
            n = int(self.headers.get("Content-Length", 0))
            if n > 15_000_000:
                raise ApiError("Request too large.", 413)
            body = json.loads(self.rfile.read(n) or b"{}")
            lang = body.get("language", "hi-IN")
            if lang not in C.LANGUAGES:
                raise ApiError("Unsupported language.", 400)
            route = self.path
            msg = limits.check(self._ip(), route)
            if msg:
                raise ApiError(msg, 429)

            if route == "/api/story":
                topic = str(body.get("topic", "")).strip()[:300]
                if not topic:
                    raise ApiError("Please enter a topic.", 400)
                return self._json({"text": make_story(topic, lang, str(body.get("tone", "warm and magical"))[:60],
                                                      bool(body.get("cast")), writer=_writer(body))})
            if route == "/api/translate":
                text = str(body.get("text", "")).strip()[:4000]
                if not text:
                    raise ApiError("There is no text to translate.", 400)
                try:  # Sarvam Translate (Mayura) first; the chat model is the safety net
                    return self._json({"text": translate_script(text, lang), "engine": "Sarvam Translate"})
                except ApiError as e:
                    if e.status in (400, 429):
                        raise
                    return self._json({"text": translate(text, lang), "engine": "Sarvam 105B"})
            if route == "/api/agent":
                q = str(body.get("message", "")).strip()
                if not q:
                    raise ApiError("Please type a question.", 400)
                return self._json({"reply": agent.ask(q)})
            if route == "/api/clone":
                if body.get("consent") is not True:
                    raise ApiError("Please confirm this is your own voice, or that you have the right to use it.", 400)
                raw = base64.b64decode(str(body.get("audio", "")), validate=False)
                if len(raw) < 20_000 or len(raw) > 6_000_000:
                    raise ApiError("Please record 10 to 15 seconds of clear speech.", 400)
                return self._json({"voice": create_clone(raw, "katha-my-voice", lang)})
            if route == "/api/analyze":
                return self._json(analyze_story(str(body.get("text", ""))))
            if route == "/api/document":
                raw = base64.b64decode(str(body.get("file", "")), validate=False)
                if not raw or len(raw) > 8_000_000:
                    raise ApiError("Please upload a file smaller than 8 MB.", 400)
                name = re.sub(r"[^A-Za-z0-9._-]", "_", str(body.get("name", "document")))[:60] or "document"
                mime = str(body.get("mime", ""))
                if mime not in DOC_TYPES:
                    raise ApiError("Please upload a PDF, PNG or JPG file.", 400)
                dlang = body.get("docLanguage", lang)
                if dlang not in C.LANGUAGES:
                    raise ApiError("Unsupported document language.", 400)
                text = parse_document(raw, name, mime, dlang)
                script = document_to_script(text, lang, bool(body.get("cast")), _writer(body))
                return self._json({"text": script, "chars": len(text)})
            if route == "/api/split":
                voice = body.get("voice")
                if voice not in C.VOICE_IDS and not is_clone(voice):
                    raise ApiError("Unknown voice.", 400)
                parts = split_script(str(body.get("text", ""))[:6000])
                if not parts:
                    raise ApiError("There is no text to narrate.", 400)
                cast = assign_voices(parts, lang, voice)
                names = {v[0]: v[1] for v in C.VOICES}
                return self._json({"parts": parts, "cast": [
                    {"name": k, "voice": v, "voiceName": "My voice" if is_clone(v) else names.get(v, v)} for k, v in cast.items()]})
            if route == "/api/tts":
                voice = body.get("voice")
                if voice not in C.VOICE_IDS and not is_clone(voice):
                    raise ApiError("Unknown voice.", 400)
                pace = max(0.5, min(2.0, float(body.get("pace", 1.0))))
                return self._json({"audio": tts_one(str(body.get("text", "")).strip()[:500], lang, voice, pace)})
            if route == "/api/transcribe":
                return self._json({"text": transcribe(body.get("audio", ""), str(body.get("mime", "audio/webm")), lang)})
            raise ApiError("Not found.", 404)
        except ApiError as e:
            self._json({"error": str(e)}, e.status if 400 <= e.status < 600 else 502)
        except Exception as e:
            self._json({"error": f"Unexpected error: {e}"}, 500)


if __name__ == "__main__":
    print(f"\n  Katha is running ->  http://localhost:{C.PORT}  (host {C.HOST})")
    print("  API key:", "found" if C.KEY else "MISSING (add SARVAM_API_KEY to .env)")
    print("  Narration model:", "set" if C.TTS_MODEL else "MISSING (add TTS_MODEL to .env)\n")
    ThreadingHTTPServer((C.HOST, C.PORT), Handler).serve_forever()
