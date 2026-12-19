"""Text helpers shared by every step.

Normalization is not re-implemented here: it is imported from
data/uyghur/uyghur_wordfreq.py, the script that builds the word list, so the
corpus and the word list can never disagree about what a "normalized" word is.
"""

from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
WORDFREQ_PATH = REPO_ROOT / "data" / "uyghur" / "uyghur_wordfreq.py"


def _load_wordfreq():
    if not WORDFREQ_PATH.is_file():
        raise ImportError(
            f"{WORDFREQ_PATH} not found. The corpus uses normalize() from the "
            "word-list script; run it from a checkout of uyghur-ocr that has "
            "data/uyghur/uyghur_wordfreq.py."
        )
    spec = importlib.util.spec_from_file_location("uyghur_wordfreq", WORDFREQ_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules.setdefault("uyghur_wordfreq", module)
    spec.loader.exec_module(module)
    return module


wordfreq = _load_wordfreq()

#: normalize() from data/uyghur/uyghur_wordfreq.py, unchanged.
normalize = wordfreq.normalize
#: The 32 letters of the Uyghur Arabic alphabet plus the hamza carrier ئ.
UYGHUR_LETTERS = frozenset(wordfreq.UYGHUR_LETTERS)
#: Reads a text file trying UTF-8, UTF-16 and Windows-1256, like the word-list script.
read_text = wordfreq.read_text


def letters(text: str) -> list[str]:
    return [ch for ch in text if ch.isalpha()]


def uyghur_share(text: str) -> float:
    """Share of letters (not digits, spaces or punctuation) that are Uyghur letters."""
    found = letters(text)
    if not found:
        return 0.0
    return sum(ch in UYGHUR_LETTERS for ch in found) / len(found)


def tokens(text: str) -> list[str]:
    """Whitespace-separated words that contain at least one letter."""
    return [t for t in text.split() if any(ch.isalpha() for ch in t)]


def word_count(text: str) -> int:
    return len(tokens(text))


def detect_script(text: str) -> str:
    """The writing system most letters belong to: arabic, latin, cyrillic or unknown."""
    counts = {"arabic": 0, "latin": 0, "cyrillic": 0}
    for ch in text:
        if not ch.isalpha():
            continue
        code = ord(ch)
        if 0x0600 <= code <= 0x06FF or 0xFB50 <= code <= 0xFEFF or 0x0750 <= code <= 0x077F:
            counts["arabic"] += 1
        elif code < 0x0250:
            counts["latin"] += 1
        elif 0x0400 <= code <= 0x04FF:
            counts["cyrillic"] += 1
    best = max(counts, key=counts.get)
    return best if counts[best] else "unknown"


_SPACES = re.compile(r"[ \t\u00A0\u2000-\u200A\u3000]+")
_BLANK_LINES = re.compile(r"\n{3,}")


def tidy(text: str) -> str:
    """Collapse runs of spaces, trim every line, and keep at most one blank line."""
    lines = [_SPACES.sub(" ", line).strip() for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    return _BLANK_LINES.sub("\n\n", "\n".join(lines)).strip()
