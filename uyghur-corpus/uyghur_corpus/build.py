"""build: run the word-frequency script on corpus/clean, copy the results to the OCR project.

  1. Each clean document is written to corpus/build/texts/<source>/<n>.txt, so
     the script's "documents" column counts documents.
  2. data/uyghur/uyghur_wordfreq.py runs on that folder.
  3. words.txt, wordlist.csv, suspicious.csv and summary.txt are copied to
     data/uyghur/wordlist/ in the OCR project, with SOURCES.txt listing the
     sources and their licences.
  4. Only with --lexicon: public/lexicon/ug-wiki.tsv (the list the app loads)
     is replaced, using the same rules as the app's own lexicon build: words of
     2+ letters, at least --min-count times, at most --max-words, then
     scripts/clean-lexicon.mjs drops excluded words and rare rounded-vowel
     misspellings. Compare with npm run eval:autocorrect before and after.
"""

from __future__ import annotations

import csv
import shutil
import subprocess
import sys
from pathlib import Path

from .config import Config
from .records import read_jsonl
from .state import load_state, now, save_state
from .textutil import REPO_ROOT, WORDFREQ_PATH

OUTPUTS = ("words.txt", "wordlist.csv", "suspicious.csv", "summary.txt")


class BuildError(Exception):
    pass


def _write_texts(config: Config, corpus_dir: Path) -> int:
    texts = corpus_dir / "build" / "texts"
    if texts.exists():
        shutil.rmtree(texts)
    count = 0
    for src in config.sources:
        clean = corpus_dir / "clean" / f"{src.name}.jsonl"
        if not clean.is_file():
            continue
        folder = texts / src.name
        folder.mkdir(parents=True, exist_ok=True)
        for n, doc in enumerate(read_jsonl(clean), 1):
            (folder / f"{n:06d}.txt").write_text(doc["text"] + "\n", encoding="utf-8")
            count += 1
    return count


def _sources_note(config: Config, corpus_dir: Path) -> str:
    state = load_state(corpus_dir)
    kept = (state.get("clean") or {}).get("sources", {})
    lines = ["Word list built from the Uyghur corpus (uyghur-corpus/) on " + now() + ".", "",
             "Source, licence, documents and words kept after cleaning:"]
    for src in config.sources:
        k = kept.get(src.name, {})
        if k.get("kept_documents"):
            lines.append(f"- {src.name} ({src.type}): {src.license}; "
                         f"{k.get('kept_documents', 0):,} documents, {k.get('kept_words', 0):,} words")
    lines += ["", "A frequency list is a fact about these texts, not a copy of them, but check each",
              "source's licence before publishing anything derived from it."]
    return "\n".join(lines) + "\n"


def _write_lexicon(wordlist_csv: Path, ocr_root: Path, min_count: int, max_words: int, note: str, log) -> int:
    tsv = ocr_root / "public" / "lexicon" / "ug-wiki.tsv"
    rows = []
    with open(wordlist_csv, encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            count = int(r["count"])
            if len(r["word"]) >= 2 and count >= min_count:
                rows.append((r["word"], count))
    rows = rows[:max_words]
    tsv.parent.mkdir(parents=True, exist_ok=True)
    tsv.write_text("".join(f"{w}\t{c}\n" for w, c in rows), encoding="utf-8")
    cleaner = ocr_root / "scripts" / "clean-lexicon.mjs"
    if not cleaner.is_file():
        raise BuildError(f"{cleaner} not found; cannot apply the app's lexicon filters")
    node = shutil.which("node")
    if not node:
        raise BuildError("node is not installed; it is needed to run scripts/clean-lexicon.mjs")
    result = subprocess.run([node, str(cleaner), str(tsv)], capture_output=True, text=True, cwd=ocr_root)
    if result.returncode != 0:
        raise BuildError(f"clean-lexicon.mjs failed:\n{result.stderr}")
    log("  " + (result.stderr.strip().splitlines() or ["lexicon cleaned"])[-1])
    (tsv.parent / "ATTRIBUTION.txt").write_text(
        "ug-wiki.tsv was built from the Uyghur corpus by uyghur-corpus/ (build --lexicon).\n"
        "Regenerate with: cd uyghur-corpus && python3 -m uyghur_corpus build --lexicon\n\n" + note,
        encoding="utf-8",
    )
    return sum(1 for _ in tsv.open(encoding="utf-8"))


def build(config: Config, corpus_dir: Path, *, ocr_root: Path = REPO_ROOT, min_count: int = 3,
          lexicon: bool = False, max_words: int = 60000, log=print) -> dict:
    corpus_dir, ocr_root = Path(corpus_dir), Path(ocr_root)
    count = _write_texts(config, corpus_dir)
    if not count:
        raise BuildError("the clean corpus is empty; run import and clean first")
    out = corpus_dir / "build" / "wordfreq"
    if out.exists():
        shutil.rmtree(out)
    log(f"  running {WORDFREQ_PATH.relative_to(REPO_ROOT)} on {count:,} documents")
    result = subprocess.run(
        [sys.executable, str(WORDFREQ_PATH), str(corpus_dir / "build" / "texts"), str(out),
         "--min-count", str(min_count)],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        raise BuildError(f"uyghur_wordfreq.py failed:\n{result.stdout}\n{result.stderr}")

    target = ocr_root / "data" / "uyghur" / "wordlist"
    target.mkdir(parents=True, exist_ok=True)
    for name in OUTPUTS:
        shutil.copy2(out / name, target / name)
    note = _sources_note(config, corpus_dir)
    (target / "SOURCES.txt").write_text(note, encoding="utf-8")
    log(f"  copied {', '.join(OUTPUTS)} to {target}")

    info = {"at": now(), "min_count": min_count, "lexicon": lexicon, "max_words": max_words,
            "documents": count, "ocr_root": str(ocr_root)}
    if lexicon:
        info["lexicon_words"] = _write_lexicon(out / "wordlist.csv", ocr_root, min_count, max_words, note, log)
        log(f"  wrote {info['lexicon_words']:,} words to public/lexicon/ug-wiki.tsv")

    state = load_state(corpus_dir)
    state["build"] = info
    save_state(corpus_dir, state)
    return info
