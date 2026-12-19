"""Cleaning: corpus/raw/<source>.jsonl -> corpus/clean/<source>.jsonl.

For every document, in this order:
  1. normalize() from data/uyghur/uyghur_wordfreq.py;
  2. drop boilerplate lines: a line found in at least 30% of a source's
     different documents (and in at least 3 of them), such as menus, footers
     and "read more" links that survived HTML extraction (copies of one
     document count once, so duplicates are not mistaken for boilerplate);
  3. remove email addresses and phone numbers;
  4. drop the document if it has fewer than 50 words, or if fewer than 80% of
     its letters are Uyghur letters;
  5. drop it if it is an exact copy of a document already kept (after
     normalization, ignoring spacing);
  6. drop it if it is a near-duplicate (Jaccard >= 0.8 on word 5-grams) of a
     document already kept.

Sources are cleaned together, in the order of sources.yaml, so a document
repeated across sources is kept once: in the first source that has it. Every
dropped document is logged with its reason in corpus/report/removed.jsonl.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
from collections import Counter
from dataclasses import asdict, dataclass
from pathlib import Path

from .config import Config
from .minhash import NearDuplicateIndex, shingles
from .records import read_jsonl, write_jsonl
from .state import load_state, now, save_state
from .textutil import detect_script, normalize, tidy, uyghur_share, word_count

REASONS = ("too_short", "not_uyghur", "exact_duplicate", "near_duplicate")


@dataclass
class Settings:
    min_words: int = 50
    min_uyghur_share: float = 0.80
    near_duplicate_threshold: float = 0.80
    shingle_words: int = 5
    boilerplate_share: float = 0.30
    boilerplate_min_docs: int = 3


# -- boilerplate ---------------------------------------------------------------

def text_hash(text: str) -> str:
    return hashlib.sha256(" ".join(text.split()).encode("utf-8")).hexdigest()


def _line_key(line: str) -> str:
    return " ".join(line.split())


def distinct_texts(texts: list[str], settings: Settings = Settings()) -> list[str]:
    """The texts with exact and near-duplicate copies left out (first copy kept)."""
    seen: set[str] = set()
    index = NearDuplicateIndex(settings.near_duplicate_threshold)
    out = []
    for i, text in enumerate(texts):
        key = text_hash(text)
        if key in seen:
            continue
        seen.add(key)
        sh = shingles(text, settings.shingle_words)
        if index.find(sh):
            continue
        index.add(str(i), sh)
        out.append(text)
    return out


def boilerplate_lines(texts: list[str], settings: Settings = Settings()) -> set[str]:
    """Lines that repeat across many different documents of one source.

    Copies of the same document count once: otherwise every line of an article
    stored three times would look like boilerplate and be cut from all three,
    instead of two copies being dropped as duplicates.
    """
    texts = distinct_texts(texts, settings)
    if len(texts) < settings.boilerplate_min_docs:
        return set()
    df: Counter = Counter()
    for text in texts:
        df.update({k for k in map(_line_key, text.split("\n")) if k})
    needed = max(settings.boilerplate_min_docs, math.ceil(settings.boilerplate_share * len(texts)))
    return {line for line, n in df.items() if n >= needed}


def remove_lines(text: str, lines: set[str]) -> tuple[str, int]:
    if not lines:
        return text, 0
    kept, removed = [], 0
    for line in text.split("\n"):
        if _line_key(line) in lines:
            removed += 1
        else:
            kept.append(line)
    return "\n".join(kept), removed


# -- emails and phone numbers --------------------------------------------------

_D = "0-9\u0660-\u0669\u06F0-\u06F9"  # ASCII, Arabic-Indic and Extended Arabic-Indic digits
EMAIL_RE = re.compile(
    r"(?<![\w.+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![\w-])"
)
_PHONE_CANDIDATE = re.compile(rf"(?<![\w{_D}+])(?:\+|00)?\(?[{_D}][{_D} ().\-]{{5,}}[{_D}](?![\w{_D}])")
_DIGIT_MAP = {**{ord(c): str(i) for i, c in enumerate("٠١٢٣٤٥٦٧٨٩")},
              **{ord(c): str(i) for i, c in enumerate("۰۱۲۳۴۵۶۷۸۹")}}


def is_phone_number(candidate: str) -> bool:
    """True for international (+.., 00..), trunk-prefixed (0..) and 11-digit mobile numbers.

    Ranges such as "1648 - 1649", years and dates have too few digits or a
    spaced dash and are kept; ISBNs (starting 97x) are kept.
    """
    digits = re.sub(r"\D", "", candidate.translate(_DIGIT_MAP))
    if not 9 <= len(digits) <= 15:
        return False
    if re.search(r"[ .\-]{2,}", candidate):  # "6471 - 6472": a range, not a number
        return False
    if candidate.startswith(("+", "00")) or digits.startswith("0"):
        return True
    return len(digits) == 11 and digits[0] == "1"


def remove_contacts(text: str) -> tuple[str, int, int]:
    """Remove email addresses and phone numbers. Returns (text, emails, phones)."""
    text, emails = EMAIL_RE.subn("", text)
    phones = 0

    def phone(m: re.Match) -> str:
        nonlocal phones
        value = m.group(0).rstrip(" .-(")
        if is_phone_number(value):
            phones += 1
            return m.group(0)[len(value):]
        return m.group(0)

    text = _PHONE_CANDIDATE.sub(phone, text)
    return text, emails, phones


# -- the whole step ------------------------------------------------------------

def clean_document(text: str, boiler: set[str]) -> tuple[str, dict]:
    """Steps 1-3 for one document (boilerplate lines found beforehand)."""
    text, boiler_removed = remove_lines(text, boiler)
    text, emails, phones = remove_contacts(text)
    return tidy(text), {"boilerplate_lines": boiler_removed, "emails": emails, "phones": phones}


def clean_corpus(config: Config, corpus_dir: Path, settings: Settings = Settings(), log=print) -> dict:
    corpus_dir = Path(corpus_dir)
    raw_dir, clean_dir, report_dir = corpus_dir / "raw", corpus_dir / "clean", corpus_dir / "report"
    clean_dir.mkdir(parents=True, exist_ok=True)
    report_dir.mkdir(parents=True, exist_ok=True)

    exact: dict[str, str] = {}
    near = NearDuplicateIndex(settings.near_duplicate_threshold)
    removed_log = []
    per_source: dict[str, dict] = {}

    for src in config.sources:
        raw_path = raw_dir / f"{src.name}.jsonl"
        out_path = clean_dir / f"{src.name}.jsonl"
        if not raw_path.is_file():
            per_source[src.name] = {"imported": False}
            out_path.unlink(missing_ok=True)
            log(f"  {src.name}: not imported yet (run: import {src.name})")
            continue

        docs = list(read_jsonl(raw_path))
        normalized = [normalize(d.get("text") or "") for d in docs]
        boiler = boilerplate_lines(normalized, settings)
        stats = {
            "imported": True,
            "raw_documents": len(docs),
            "raw_words": sum(word_count(t) for t in normalized),
            "kept_documents": 0,
            "kept_words": 0,
            "removed": {r: 0 for r in REASONS},
            "boilerplate_lines": 0,
            "emails_removed": 0,
            "phones_removed": 0,
        }
        kept = []
        for doc, text in zip(docs, normalized):
            text, changes = clean_document(text, boiler)
            stats["boilerplate_lines"] += changes["boilerplate_lines"]
            stats["emails_removed"] += changes["emails"]
            stats["phones_removed"] += changes["phones"]

            words = word_count(text)
            reason, other, similarity = None, None, None
            if words < settings.min_words:
                reason = "too_short"
            elif uyghur_share(text) < settings.min_uyghur_share:
                reason = "not_uyghur"
            else:
                key = text_hash(text)
                if key in exact:
                    reason, other = "exact_duplicate", exact[key]
                else:
                    sh = shingles(text, settings.shingle_words)
                    hit = near.find(sh)
                    if hit:
                        reason, other, similarity = "near_duplicate", hit[0], round(hit[1], 3)
                    else:
                        exact[key] = doc["id"]
                        near.add(doc["id"], sh)

            if reason:
                stats["removed"][reason] += 1
                entry = {"id": doc["id"], "source": src.name, "url": doc.get("url"),
                         "title": doc.get("title"), "reason": reason, "words": words}
                if other:
                    entry["duplicate_of"] = other
                if similarity is not None:
                    entry["similarity"] = similarity
                if reason == "not_uyghur":
                    entry["uyghur_share"] = round(uyghur_share(text), 3)
                removed_log.append(entry)
                continue

            kept.append({**doc, "text": text, "script": detect_script(text)})
            stats["kept_documents"] += 1
            stats["kept_words"] += words

        write_jsonl(out_path, kept)
        per_source[src.name] = stats
        removed = sum(stats["removed"].values())
        log(f"  {src.name}: kept {stats['kept_documents']} of {len(docs)} documents ({removed} removed)")

    # A source taken out of sources.yaml must not linger in the clean corpus.
    for stale in clean_dir.glob("*.jsonl"):
        if stale.stem not in per_source:
            stale.unlink()
            log(f"  removed stale {stale.relative_to(corpus_dir)} (not in sources.yaml)")

    with open(report_dir / "removed.jsonl", "w", encoding="utf-8") as f:
        for entry in removed_log:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")

    state = load_state(corpus_dir)
    state["clean"] = {"at": now(), "settings": asdict(settings), "sources": per_source}
    save_state(corpus_dir, state)
    return per_source
