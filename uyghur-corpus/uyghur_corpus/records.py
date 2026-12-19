"""The one document format every step reads and writes, as JSON Lines.

Each line of corpus/raw/<source>.jsonl and corpus/clean/<source>.jsonl is:

    {"id", "source", "url", "title", "text", "license", "date", "script"}

`url` is the web address for websites and the path relative to the source
folder for local files. `date` is YYYY-MM-DD when one is known, else null.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Iterable, Iterator

from .textutil import detect_script

FIELDS = ("id", "source", "url", "title", "text", "license", "date", "script")


def make_id(source: str, key: str) -> str:
    """Stable id: the same file or URL gets the same id on every import."""
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:16]
    return f"{source}:{digest}"


def make_doc(*, source: str, key: str, url: str | None, title: str | None, text: str,
             license: str, date: str | None) -> dict:
    return {
        "id": make_id(source, key),
        "source": source,
        "url": url,
        "title": title,
        "text": text,
        "license": license,
        "date": date,
        "script": detect_script(text),
    }


def write_jsonl(path: Path, docs: Iterable[dict]) -> int:
    """Write atomically, so an interrupted run never leaves half a file."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    count = 0
    with open(tmp, "w", encoding="utf-8") as f:
        for doc in docs:
            f.write(json.dumps({k: doc.get(k) for k in FIELDS}, ensure_ascii=False) + "\n")
            count += 1
    os.replace(tmp, path)
    return count


def read_jsonl(path: Path) -> Iterator[dict]:
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield json.loads(line)
