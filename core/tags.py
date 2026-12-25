"""Direction tags: sanitising and splitting a script into voice-sized parts.

The voice model accepts 8 emotion tags and 4 sound tags, 500 characters per
request. Emotion fades inside long text, so each sentence is its own part and
the active emotion tag is repeated at the start of every part.
"""
import re

EMOTIONS = ["happy", "sad", "angry", "fear", "confused", "lust", "whisper", "shout"]
SOUNDS = ["LAUGH", "CRY", "SIGH", "COUGH"]
EMO_RE = "|".join(EMOTIONS)
SND_RE = "|".join(SOUNDS)
LABEL_RE = re.compile(r"^\s*([A-Za-z][A-Za-z ]{0,19}):\s*(.+)$")
OPEN_RE = re.compile(rf"<({EMO_RE})>")
CLOSE_RE = re.compile(rf"</({EMO_RE})>")


def sanitize(text):
    """Keep only the 12 supported tags; drop markdown and any other markup."""
    text = re.sub(rf"</?(?!(?:{EMO_RE})\b)[A-Za-z][^>]*>", "", text)
    text = re.sub(rf"\[(?!(?:{SND_RE})\])[^\]]*\]", "", text)
    text = re.sub(r"[*#_`~]+", "", text)
    return re.sub(r"[ \t]+", " ", text).strip()


def _sentences(block):
    block = re.sub(rf"(?<=[.!?।॥])\s*(<(?:{EMO_RE})>)", r"\n\1", block)  # tag opens a new sentence
    block = re.sub(rf"(<(?:{EMO_RE})>)\s+", r"\1", block)                 # no space after a tag
    return [s.strip() for s in re.split(r"(?<=[.!?।॥])\s+|\n+", block) if s.strip()]


def split_script(text, limit=260):
    """Return parts: [{text, display, emotion, speaker}]. `speaker` is the
    character label from lines like `Mira: ...` (default 'Narrator')."""
    text = sanitize(text)
    raw = []  # (speaker, sentence)
    speaker = "Narrator"
    for line in text.splitlines():
        m = LABEL_RE.match(line)
        if m and not line.lstrip().startswith(("<", "[")):
            speaker, line = m.group(1).strip().title(), m.group(2)
        for s in _sentences(line):
            raw.append((speaker, s))

    parts, active = [], None   # parts: [speaker, text]
    for who, s in raw:
        starts_tag = bool(re.match(rf"<({EMO_RE})>", s))
        if re.match(rf"</({EMO_RE})>", s):
            active = None
            s = re.sub(rf"^(</({EMO_RE})>\s*)+", "", s)
            if not s:
                continue
        body = s if (starts_tag or not active) else f"<{active}>{s}"
        for m in OPEN_RE.finditer(s):
            active = m.group(1)
        if CLOSE_RE.search(s):
            active = None
        if (len(parts) > 1 and not starts_tag and parts[-1][0] == who
                and len(parts[-1][1]) + len(s) + 1 <= limit and not OPEN_RE.search(s)):
            prev = re.match(rf"<({EMO_RE})>", parts[-1][1])
            if (prev and active == prev.group(1)) or (not prev and not active):
                parts[-1][1] += " " + s
                continue
        while len(body) > limit:  # very long sentence
            cut = max(body.rfind(", ", 0, limit), body.rfind(" ", 0, limit))
            cut = cut if cut > 20 else limit
            parts.append([who, body[:cut].strip()])
            body = body[cut:].strip()
            if active and not body.startswith("<"):
                body = f"<{active}>{body}"
        parts.append([who, body])

    if parts and len(parts[0][1]) > 110:  # short first part -> faster first sound
        first = parts[0][1]
        cut = first.find(", ", 40, 110)
        if cut != -1:
            m = re.match(rf"<({EMO_RE})>", first)
            rest = first[cut + 1:].strip()
            parts[0:1] = [[parts[0][0], first[:cut + 1].strip()],
                          [parts[0][0], (f"<{m.group(1)}>" if m else "") + rest]]
    out = []
    for who, p in parts:
        clean = re.sub(r"<[^>]*>|\[[^\]]*\]", "", p)
        if re.search(r"\w", clean):  # skip tag-only parts (they cause a 400)
            m = re.match(rf"<({EMO_RE})>", p)
            out.append({"text": p, "display": re.sub(r"\s+", " ", clean).strip(),
                        "emotion": m.group(1) if m else None, "speaker": who})
    return out
