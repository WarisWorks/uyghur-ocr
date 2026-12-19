"""remove-source: delete one source everywhere.

  * its raw and clean files, and its entry in corpus/state.json;
  * its entry in sources.yaml (edited as text, so your comments and layout
    stay; the result is re-read and checked before it is saved);
  * then the corpus is cleaned again, because documents in other sources that
    were dropped as duplicates of the removed source's documents now belong in
    the corpus; and the report is rewritten;
  * if a word list was built before, it is built again without the source.
"""

from __future__ import annotations

import re
from pathlib import Path

import yaml

from .state import load_state, save_state


class RemoveError(Exception):
    pass


def remove_yaml_entry(text: str, name: str) -> str:
    """Return sources.yaml text without the list item whose name is `name`."""
    lines = text.splitlines(keepends=True)
    item_start = re.compile(r"^(\s*)-\s")
    # Find every item of the list: a "- " line and the lines indented under it.
    blocks: list[tuple[int, int]] = []
    i = 0
    while i < len(lines):
        m = item_start.match(lines[i])
        if m:
            indent = len(m.group(1))
            j = i + 1
            while j < len(lines):
                stripped = lines[j].strip()
                if stripped and not stripped.startswith("#"):
                    lead = len(lines[j]) - len(lines[j].lstrip())
                    if lead <= indent:
                        break
                j += 1
            # Trailing blank and comment lines belong to the next item, not this one.
            while j > i + 1 and (not lines[j - 1].strip() or lines[j - 1].lstrip().startswith("#")):
                j -= 1
            blocks.append((i, j))
            i = j
        else:
            i += 1

    name_re = re.compile(rf"""^\s*(?:-\s+)?name:\s*(['"]?){re.escape(name)}\1\s*(#.*)?$""")
    matches = [(a, b) for a, b in blocks if any(name_re.match(lines[k]) for k in range(a, b))]
    if len(matches) != 1:
        raise RemoveError(f"could not find exactly one entry named {name!r} in sources.yaml")
    a, b = matches[0]
    return "".join(lines[:a] + lines[b:])


def remove_from_sources_yaml(path: Path, name: str) -> bool:
    """Edit sources.yaml in place. Returns False if the source was not listed."""
    path = Path(path)
    text = path.read_text(encoding="utf-8")
    before = (yaml.safe_load(text) or {}).get("sources") or []
    if not any(isinstance(s, dict) and s.get("name") == name for s in before):
        return False
    new_text = remove_yaml_entry(text, name)
    after = (yaml.safe_load(new_text) or {}).get("sources") or []
    expected = [s for s in before if not (isinstance(s, dict) and s.get("name") == name)]
    if after != expected:
        raise RemoveError(
            "editing sources.yaml would change other entries; remove the entry by hand, "
            "then run remove-source again"
        )
    path.write_text(new_text, encoding="utf-8")
    return True


def remove_source_data(corpus_dir: Path, name: str) -> list[str]:
    """Delete the source's files and state. Returns what was deleted."""
    corpus_dir = Path(corpus_dir)
    deleted = []
    for sub in ("raw", "clean"):
        p = corpus_dir / sub / f"{name}.jsonl"
        if p.exists():
            p.unlink()
            deleted.append(str(p.relative_to(corpus_dir)))
    state = load_state(corpus_dir)
    found = state.get("sources", {}).pop(name, None) is not None
    if state.get("clean"):
        found = state["clean"].get("sources", {}).pop(name, None) is not None or found
    if found:
        deleted.append("state.json entry")
    save_state(corpus_dir, state)
    return deleted
