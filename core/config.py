"""Settings, language list and voice catalogue."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_env():
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_env()
KEY = os.environ.get("SARVAM_API_KEY", "")
CHAT_MODEL = os.environ.get("CHAT_MODEL", "sarvam-105b-conversations")
TTS_MODEL = os.environ.get("TTS_MODEL", "")      # private: set in .env only
STT_MODEL = os.environ.get("STT_MODEL", "saarika:v2.5")
TRANSLATE_MODEL = os.environ.get("TRANSLATE_MODEL", "mayura:v1")
# story writers: key -> (label, model id). Token Factory models use the /v2 endpoint.
WRITERS = {
    "sarvam": ("Sarvam 105B", CHAT_MODEL),
    "gemma": ("Gemma 4 · Token Factory", os.environ.get("WRITER_GEMMA", "gemma4")),
    "glm": ("GLM 5.3 Flash · Token Factory", os.environ.get("WRITER_GLM", "glm5.3-flash")),
}
PORT = int(os.environ.get("PORT", "8000"))
HOST = os.environ.get("HOST") or ("0.0.0.0" if os.environ.get("RENDER") else "127.0.0.1")          # set HOST=0.0.0.0 when hosting online
BEHIND_PROXY = os.environ.get("BEHIND_PROXY", "1" if os.environ.get("RENDER") else "") == "1"  # trust X-Forwarded-For (hosting)
# usage limits for a public link (override in the host's environment settings)
LIM_STORY = int(os.environ.get("LIM_STORY", "12"))   # story/translate/mic calls per IP per hour
LIM_TTS = int(os.environ.get("LIM_TTS", "90"))       # voice clips per IP per hour
DAY_STORY = int(os.environ.get("DAY_STORY", "400"))  # all visitors, per day
DAY_TTS = int(os.environ.get("DAY_TTS", "1500"))
AGENT_KEY = os.environ.get("SARVAM_AGENT_API_KEY") or os.environ.get("SARVAM_AGENT_KEY", "")   # Voice Agents has its own key (platform > Voice Agents > API keys)

APP_ID = os.environ.get("SARVAM_APP_ID", "")
ORG_ID = os.environ.get("SARVAM_ORG_ID", "")
WORKSPACE_ID = os.environ.get("SARVAM_WORKSPACE_ID", "")
LIM_CLONE = int(os.environ.get("LIM_CLONE", "3"))
DAY_CLONE = int(os.environ.get("DAY_CLONE", "40"))
LIM_DOC = int(os.environ.get("LIM_DOC", "4"))        # document reads per IP per hour
DAY_DOC = int(os.environ.get("DAY_DOC", "60"))
API = "https://api.sarvam.ai"

LANGUAGES = {
    "hi-IN": "Hindi", "en-IN": "English", "bn-IN": "Bengali", "ta-IN": "Tamil",
    "te-IN": "Telugu", "gu-IN": "Gujarati", "kn-IN": "Kannada",
    "ml-IN": "Malayalam", "mr-IN": "Marathi", "pa-IN": "Punjabi", "od-IN": "Odia",
}
NATIVE = {
    "hi-IN": "हिन्दी", "en-IN": "English", "bn-IN": "বাংলা", "ta-IN": "தமிழ்",
    "te-IN": "తెలుగు", "gu-IN": "ગુજરાતી", "kn-IN": "ಕನ್ನಡ", "ml-IN": "മലയാളം",
    "mr-IN": "मराठी", "pa-IN": "ਪੰਜਾਬੀ", "od-IN": "ଓଡ଼ିଆ",
}
# (voice id, label, style, language prefix)
VOICES = [
    ("roopa_hi_narration", "Roopa", "Narration", "hi"),
    ("simran_hi_narration", "Simran", "Narration", "hi"),
    ("shubh_hi_stories_mixed", "Shubh", "Suspense", "hi"),
    ("mukul_hi_suspense", "Mukul", "Suspense", "hi"),
    ("sanchita_hi_romantic", "Sanchita", "Romantic", "hi"),
    ("simran_hi_latenight", "Simran", "Whisper", "hi"),
    ("ratan_hi_latenight_warm", "Ratan", "Whisper", "hi"),
    ("chhavi_hi_kids", "Chhavi", "Kids", "hi"),
    ("kunal_hi_kids", "Kunal", "Kids", "hi"),
    ("ashok_hi_character", "Ashok", "Character", "hi"),
    ("advait_hi_character", "Advait", "Character", "hi"),
    ("girish_hi_devotional", "Girish", "Devotional", "hi"),
    ("anand_hi_documentary", "Anand", "Documentary", "hi"),
    ("chandrika_en_stories", "Chandrika", "Narration", "en"),
    ("shubh_en_narration", "Shubh", "Narration", "en"),
    ("rustom_en_suspense", "Rustom", "Suspense", "en"),
    ("varun_en_suspense", "Varun", "Suspense", "en"),
    ("neha_en_latenight", "Neha", "Whisper", "en"),
    ("nupur_en_kids", "Nupur", "Kids", "en"),
    ("girish_en_documentary", "Girish", "Documentary", "en"),
    ("mrunal_mr_narration", "Mrunal", "Narration", "mr"),
    ("mukul_mr_stories", "Mukul", "Stories", "mr"),
    ("gokul_ta_narration", "Gokul", "Narration", "ta"),
    ("aravind_ta_suspense", "Aravind", "Suspense", "ta"),
    ("kavitha_te_narration", "Kavitha", "Narration", "te"),
    ("tarun_te_narration", "Tarun", "Narration", "te"),
    ("suchitra_kn_narration", "Suchitra", "Narration", "kn"),
    ("harpreet_pa_narration", "Harpreet", "Narration", "pa"),
    ("bimal_bn_suspense", "Bimal", "Suspense", "bn"),
]
VOICE_IDS = {v[0] for v in VOICES}


def voices_for(lang_code):
    """Voices for a language; Gujarati, Malayalam and Odia use Hindi voices."""
    prefix = lang_code.split("-")[0]
    lst = [v for v in VOICES if v[3] == prefix]
    return lst or [v for v in VOICES if v[3] == "hi"]
