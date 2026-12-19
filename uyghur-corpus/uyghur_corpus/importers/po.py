"""Import gettext .po translation files (for example from the ugubuntu project).

Each .po file becomes one document made of its translations (msgstr), one per
line. Untranslated and fuzzy (unchecked) entries, the header and obsolete
entries are left out, as are files whose header names another language.
Keyboard accelerators (_File, &File), printf/format placeholders and markup
are removed, since they are not Uyghur text.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

from ..config import Source
from ..records import make_doc
from ..textutil import read_text

_ESCAPES = {"n": "\n", "t": "\t", "r": "", '"': '"', "\\": "\\", "a": "", "b": "", "f": "", "v": ""}
_ESCAPE_RE = re.compile(r"\\(.)")
_KEYWORD = re.compile(r"^(msgctxt|msgid_plural|msgid|msgstr(?:\[(\d+)\])?)\s+(\".*\")\s*$")
_PLACEHOLDERS = [
    re.compile(r"%(?:\d+\$)?(?:\([^)]*\))?[-+ #0]*\d*(?:\.\d+)?[hlLqjzt]*[sdiufFeEgGxXocpn%]"),  # printf
    re.compile(r"\$\{?[A-Za-z_][A-Za-z0-9_]*\}?"),  # $VAR, ${VAR}
    re.compile(r"\{[A-Za-z0-9_.:]*\}"),               # {0}, {name}
    re.compile(r"<[^>]{1,200}>"),                     # <b>, </a>
]
_ACCELERATOR = re.compile(r"(?<![\w&_])[_&](?=\w)")


@dataclass
class Entry:
    msgctxt: str | None = None
    msgid: str = ""
    msgid_plural: str | None = None
    msgstr: list[str] = field(default_factory=list)
    fuzzy: bool = False
    obsolete: bool = False


def _unquote(token: str) -> str:
    return _ESCAPE_RE.sub(lambda m: _ESCAPES.get(m.group(1), m.group(1)), token[1:-1])


def parse_po(text: str) -> list[Entry]:
    entries: list[Entry] = []
    cur = Entry()
    field_name: str | None = None
    msgstr_index = 0
    started = False

    def flush():
        nonlocal cur, field_name, started
        if started:
            entries.append(cur)
        cur, field_name, started = Entry(), None, False

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            flush()
            continue
        if line.startswith("#~"):
            if started and not cur.obsolete:
                flush()
            cur.obsolete = True
            started = True
            continue
        if line.startswith("#"):
            if started and field_name in ("msgstr",):
                flush()
            if line.startswith("#,") and "fuzzy" in line:
                cur.fuzzy = True
            continue
        m = _KEYWORD.match(line)
        if m:
            keyword, index, value = m.group(1), m.group(2), _unquote(m.group(3))
            if cur.obsolete or (keyword in ("msgctxt", "msgid") and field_name == "msgstr"):
                flush()
            started = True
            if keyword == "msgctxt":
                cur.msgctxt, field_name = value, "msgctxt"
            elif keyword == "msgid":
                cur.msgid, field_name = value, "msgid"
            elif keyword == "msgid_plural":
                cur.msgid_plural, field_name = value, "msgid_plural"
            else:
                msgstr_index = int(index) if index else 0
                while len(cur.msgstr) <= msgstr_index:
                    cur.msgstr.append("")
                cur.msgstr[msgstr_index] = value
                field_name = "msgstr"
            continue
        if line.startswith('"') and line.endswith('"') and field_name:
            value = _unquote(line)
            if field_name == "msgstr":
                cur.msgstr[msgstr_index] += value
            elif field_name == "msgid":
                cur.msgid += value
            elif field_name == "msgid_plural":
                cur.msgid_plural = (cur.msgid_plural or "") + value
            elif field_name == "msgctxt":
                cur.msgctxt = (cur.msgctxt or "") + value
    flush()
    return entries


def header_fields(entries: list[Entry]) -> dict:
    for e in entries:
        if e.msgid == "" and e.msgctxt is None and not e.obsolete and e.msgstr:
            out = {}
            for line in e.msgstr[0].split("\n"):
                key, sep, value = line.partition(":")
                if sep:
                    out[key.strip().lower()] = value.strip()
            return out
    return {}


def clean_translation(text: str) -> str:
    for pattern in _PLACEHOLDERS:
        text = pattern.sub(" ", text)
    text = _ACCELERATOR.sub("", text)
    return " ".join(text.split())


def po_text(entries: list[Entry]) -> str:
    lines = []
    for e in entries:
        if e.obsolete or e.fuzzy or e.msgid == "":
            continue
        for s in e.msgstr:
            s = clean_translation(s)
            if s:
                lines.append(s)
    return "\n".join(lines)


def import_po(source: Source, log) -> tuple[list[dict], list[dict]]:
    root = Path(source.path)
    if not root.exists():
        return [], [{"path": str(root), "reason": "path not found"}]
    if root.is_file():
        files, base = [root], root.parent
    else:
        files = sorted(p for p in root.rglob("*.po") if p.is_file()
                       and not any(part.startswith(".") for part in p.relative_to(root).parts))
        base = root

    docs, skipped = [], []
    for path in files:
        rel = path.relative_to(base).as_posix()
        try:
            entries = parse_po(read_text(path))
        except (OSError, UnicodeError) as e:
            skipped.append({"path": rel, "reason": f"could not read ({e.__class__.__name__})"})
            continue
        header = header_fields(entries)
        language = header.get("language", "")
        if language and not language.lower().startswith("ug"):
            skipped.append({"path": rel, "reason": f"Language: {language}, not Uyghur"})
            continue
        text = po_text(entries)
        if not text:
            skipped.append({"path": rel, "reason": "no translated, non-fuzzy entries"})
            continue
        m = re.match(r"(\d{4}-\d{2}-\d{2})", header.get("po-revision-date", ""))
        docs.append(make_doc(source=source.name, key=rel, url=rel, title=path.name, text=text,
                             license=source.license, date=m.group(1) if m else None))
    log(f"  {source.name}: {len(docs)} documents from {len(files)} .po files, {len(skipped)} skipped")
    return docs, skipped
