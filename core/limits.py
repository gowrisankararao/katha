"""Simple usage limits so a public link cannot drain your Sarvam credits."""
import threading
import time

from . import config as C

# route -> (max per IP per hour, max per day for everyone)
RULES = {
    "/api/story": (C.LIM_STORY, C.DAY_STORY),
    "/api/translate": (C.LIM_STORY, C.DAY_STORY),
    "/api/agent": (C.LIM_DOC, C.DAY_DOC),
    "/api/sarvam": (30, 300),
    "/api/clone": (C.LIM_CLONE, C.DAY_CLONE),
    "/api/analyze": (C.LIM_STORY, C.DAY_STORY),
    "/api/transcribe": (C.LIM_STORY, C.DAY_STORY),
    "/api/tts": (C.LIM_TTS, C.DAY_TTS),
    "/api/document": (C.LIM_DOC, C.DAY_DOC),
}
_lock = threading.Lock()
_ip_hits = {}    # (ip, route) -> [timestamps]
_day_hits = {}   # (route, yyyy-mm-dd) -> count


def check(ip, route, now=None):
    """Return None if allowed, or a friendly message if the limit is reached."""
    rule = RULES.get(route)
    if not rule:
        return None
    per_ip, per_day = rule
    now = now or time.time()
    day = time.strftime("%Y-%m-%d", time.gmtime(now))
    with _lock:
        hits = [t for t in _ip_hits.get((ip, route), []) if now - t < 3600]
        if len(hits) >= per_ip:
            return "You have reached the hourly limit for this demo. Please try again in a little while."
        if _day_hits.get((route, day), 0) >= per_day:
            return "The demo has reached its daily limit. Please come back tomorrow, or run Katha locally from GitHub."
        hits.append(now)
        _ip_hits[(ip, route)] = hits
        _day_hits[(route, day)] = _day_hits.get((route, day), 0) + 1
    return None
