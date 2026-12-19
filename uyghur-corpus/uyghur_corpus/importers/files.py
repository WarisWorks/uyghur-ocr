"""Import a local folder of .txt, .md, .html, .docx and .pdf files.

Each file becomes one document. Files that cannot be read are listed with the
reason (for the report) instead of stopping the import.
"""

from __future__ import annotations

import re
import zipfile
from datetime import date as _date
from pathlib import Path
from xml.etree import ElementTree

from ..config import Source
from ..html_text import extract as extract_html
from ..records import make_doc
from ..textutil import letters, read_text

FILE_TYPES = (".txt", ".md", ".html", ".htm", ".docx", ".pdf")
#: A PDF page with fewer letters than this on average is taken to be a scan with no text layer.
MIN_PDF_LETTERS_PER_PAGE = 20

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
_DATE = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


class SkipFile(Exception):
    """The file is left out; the message is the reason shown in the report."""


def _mtime_date(path: Path) -> str:
    return _date.fromtimestamp(path.stat().st_mtime).isoformat()


# -- one reader per file type ------------------------------------------------

def read_plain(path: Path) -> tuple[str | None, str, str | None]:
    return path.stem, read_text(path), None


_MD_RULES = [
    (re.compile(r"^```.*?^```[ \t]*$", re.M | re.S), ""),       # fenced code
    (re.compile(r"!\[[^\]]*\]\([^)]*\)"), ""),                   # images
    (re.compile(r"\[([^\]]*)\]\([^)]*\)"), r"\1"),               # links -> their text
    (re.compile(r"^\s{0,3}(#{1,6}|>+|[-*+]|\d+[.)])\s+", re.M), ""),  # heading, quote, list marks
    (re.compile(r"^\s*([-*_]\s*){3,}$", re.M), ""),              # horizontal rules
    (re.compile(r"(\*\*|__|\*|_|`)(?=\S)(.+?)(?<=\S)\1"), r"\2"), # emphasis, inline code
    (re.compile(r"<[^>]+>"), " "),                               # inline HTML
]


def read_markdown(path: Path) -> tuple[str | None, str, str | None]:
    text = read_text(path)
    title = None
    m = re.search(r"^\s{0,3}#\s+(.+)$", text, re.M)
    if m:
        title = m.group(1).strip()
    for pattern, repl in _MD_RULES:
        text = pattern.sub(repl, text)
    return title or path.stem, text, None


def read_html(path: Path) -> tuple[str | None, str, str | None]:
    page = extract_html(read_text(path))
    return page.title or path.stem, page.text, page.date


def read_docx(path: Path) -> tuple[str | None, str, str | None]:
    try:
        with zipfile.ZipFile(path) as z:
            body = ElementTree.fromstring(z.read("word/document.xml"))
            core = ElementTree.fromstring(z.read("docProps/core.xml")) if "docProps/core.xml" in z.namelist() else None
    except (zipfile.BadZipFile, KeyError, ElementTree.ParseError) as e:
        raise SkipFile(f"not a readable .docx ({e.__class__.__name__})") from None

    paragraphs = []
    for p in body.iter(f"{W}p"):
        parts = []
        for node in p.iter():
            if node.tag == f"{W}t" and node.text:
                parts.append(node.text)
            elif node.tag == f"{W}tab":
                parts.append("\t")
            elif node.tag in (f"{W}br", f"{W}cr"):
                parts.append("\n")
        paragraphs.append("".join(parts))

    title = doc_date = None
    if core is not None:
        for node in core:
            local = node.tag.rsplit("}", 1)[-1]
            if local == "title" and (node.text or "").strip():
                title = node.text.strip()
            elif local in ("created", "modified") and node.text and not doc_date:
                m = _DATE.search(node.text)
                doc_date = m.group(0) if m else None
    return title or path.stem, "\n".join(paragraphs), doc_date


def read_pdf(path: Path) -> tuple[str | None, str, str | None]:
    try:
        from pypdf import PdfReader
        from pypdf.errors import PdfReadError
    except ImportError:  # pragma: no cover - documented in requirements.txt
        raise SkipFile("pypdf is not installed (pip install -r requirements.txt)") from None
    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted and not reader.decrypt(""):
            raise SkipFile("encrypted PDF")
        pages = [(page.extract_text() or "") for page in reader.pages]
    except SkipFile:
        raise
    except (PdfReadError, ValueError, KeyError, OSError) as e:
        raise SkipFile(f"not a readable PDF ({e.__class__.__name__})") from None
    text = "\n\n".join(pages)
    if not pages or len(letters(text)) < MIN_PDF_LETTERS_PER_PAGE * len(pages):
        raise SkipFile("no text layer (a scanned PDF needs OCR first)")
    meta = reader.metadata or {}
    title = (meta.get("/Title") or "").strip() or None
    doc_date = None
    m = re.match(r"D:(\d{4})(\d{2})(\d{2})", str(meta.get("/CreationDate") or ""))
    if m:
        doc_date = "-".join(m.groups())
    return title or path.stem, text, doc_date


READERS = {
    ".txt": read_plain,
    ".md": read_markdown,
    ".html": read_html,
    ".htm": read_html,
    ".docx": read_docx,
    ".pdf": read_pdf,
}


def import_files(source: Source, log) -> tuple[list[dict], list[dict]]:
    """Return (documents, skipped files)."""
    root = Path(source.path)
    if not root.exists():
        return [], [{"path": str(root), "reason": "folder not found"}]
    wanted = tuple(source.extensions or FILE_TYPES)
    unknown = [e for e in wanted if e not in READERS]
    if unknown:
        return [], [{"path": str(root), "reason": f"unsupported extensions in sources.yaml: {', '.join(unknown)}"}]

    if root.is_file():
        files, base = [root], root.parent
    else:
        files = sorted(
            p for p in root.rglob("*")
            if p.is_file() and p.suffix.lower() in wanted
            and not any(part.startswith(".") for part in p.relative_to(root).parts)
        )
        base = root

    docs, skipped = [], []
    for path in files:
        rel = path.relative_to(base).as_posix()
        try:
            title, text, doc_date = READERS[path.suffix.lower()](path)
        except SkipFile as e:
            skipped.append({"path": rel, "reason": str(e)})
            continue
        except (OSError, UnicodeError) as e:
            skipped.append({"path": rel, "reason": f"could not read ({e.__class__.__name__})"})
            continue
        docs.append(make_doc(source=source.name, key=rel, url=rel, title=title, text=text,
                             license=source.license, date=doc_date or _mtime_date(path)))
    log(f"  {source.name}: {len(docs)} documents from {len(files)} files, {len(skipped)} skipped")
    return docs, skipped
