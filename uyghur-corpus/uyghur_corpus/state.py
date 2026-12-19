"""corpus/state.json: what was imported, cleaned and built, for the report."""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path


def now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def load_state(corpus_dir: Path) -> dict:
    path = Path(corpus_dir) / "state.json"
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    return {"sources": {}, "clean": None, "build": None}


def save_state(corpus_dir: Path, state: dict) -> None:
    path = Path(corpus_dir) / "state.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)
