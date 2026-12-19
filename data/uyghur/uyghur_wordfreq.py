#!/usr/bin/env python3
"""
Uyghur word-frequency list builder (Uyghur Arabic script / UEY).

Reads every text file in a folder (and its subfolders), cleans and
normalizes the Uyghur text, counts every word, and writes:

  wordlist.csv     rank, word, count, per_million, documents
  words.txt        one word per line, most frequent first (for Imla / autocomplete)
  suspicious.csv   words with letters that are NOT in the Uyghur alphabet
                   (typos, Persian/Arabic letters, OCR mistakes) - check these by hand
  summary.txt      totals

Usage:
  python3 uyghur_wordfreq.py  INPUT_FOLDER  OUTPUT_FOLDER  [--min-count 2] [--min-length 1]

Example:
  python3 uyghur_wordfreq.py ./texts ./result --min-count 3

Only uses the Python standard library (Python 3.8+).
"""

import argparse
import csv
import html
import re
import sys
import unicodedata
from collections import Counter
from pathlib import Path

# ---------------------------------------------------------------------------
# The 32 letters of the Uyghur Arabic-script alphabet (UEY)
# ---------------------------------------------------------------------------
UYGHUR_LETTERS = set(
    "\u0627"  # ا  a
    "\u06D5"  # ە  e
    "\u0628"  # ب  b
    "\u067E"  # پ  p
    "\u062A"  # ت  t
    "\u062C"  # ج  j
    "\u0686"  # چ  ch
    "\u062E"  # خ  x
    "\u062F"  # د  d
    "\u0631"  # ر  r
    "\u0632"  # ز  z
    "\u0698"  # ژ  zh
    "\u0633"  # س  s
    "\u0634"  # ش  sh
    "\u063A"  # غ  gh
    "\u0641"  # ف  f
    "\u0642"  # ق  q
    "\u0643"  # ك  k
    "\u06AF"  # گ  g
    "\u06AD"  # ڭ  ng
    "\u0644"  # ل  l
    "\u0645"  # م  m
    "\u0646"  # ن  n
    "\u06BE"  # ھ  h
    "\u0648"  # و  o
    "\u06C7"  # ۇ  u
    "\u06C6"  # ۆ  ö
    "\u06C8"  # ۈ  ü
    "\u06CB"  # ۋ  w
    "\u06D0"  # ې  é
    "\u0649"  # ى  i
    "\u064A"  # ي  y
    "\u0626"  # ئ  hamza
)

# Safe one-to-one fixes: letters that are always wrong in Uyghur text
# and have only one correct Uyghur replacement.
SAFE_FIXES = {
    "\u06A9": "\u0643",  # ک Persian kaf      -> ك
    "\u06AA": "\u0643",  # ڪ swash kaf        -> ك
    "\u0623": "\u0627",  # أ alef+hamza above -> ا
    "\u0625": "\u0627",  # إ alef+hamza below -> ا
    "\u0622": "\u0627",  # آ alef madda       -> ا
    "\u06C0": "\u06D5",  # ۀ heh+yeh above    -> ە
}

# Characters to delete: tatweel (kashida), zero-width marks, direction marks,
# and Arabic short-vowel marks (harakat), which are not used in Uyghur.
REMOVE_RE = re.compile(
    "[\u0640"            # ـ tatweel
    "\u200B-\u200F"      # zero-width space / ZWNJ / ZWJ / LRM / RLM
    "\u202A-\u202E"      # embedding / override marks
    "\u2066-\u2069"      # isolate marks
    "\uFEFF"             # BOM
    "\u064B-\u0653"      # harakat (fatha, kasra, shadda, sukun ...)
    "\u0670]"            # superscript alef
)

# A "word" = a run of Arabic-block letters (U+0600-U+06FF).
WORD_RE = re.compile("[\u0621-\u064A\u066E-\u06D5\u06EE\u06EF\u06FA-\u06FF]+")

TAG_RE = re.compile(r"<[^>]+>")
FILE_TYPES = {".txt", ".md", ".html", ".htm", ".csv", ".tsv", ".srt", ".json", ".xml"}


def read_text(path: Path) -> str:
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-16", "cp1256"):
        try:
            text = raw.decode(enc)
            # utf-16 "succeeds" on almost anything; accept only if it has Arabic letters
            if enc == "utf-16" and not re.search("[\u0600-\u06FF]", text):
                continue
            return text
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="ignore")


def normalize(text: str) -> str:
    if text.lower().lstrip().startswith(("<!doctype", "<html")) or "</p>" in text:
        text = TAG_RE.sub(" ", text)
    text = html.unescape(text)
    # NFKC turns Arabic "presentation forms" (FB50-FEFF, used by old
    # Uyghur software) into normal letters, e.g. ﺋ -> ئ , ﻼ -> لا
    text = unicodedata.normalize("NFKC", text)
    text = REMOVE_RE.sub("", text)
    for bad, good in SAFE_FIXES.items():
        text = text.replace(bad, good)
    # hamza written as separate ء / ٴ before a letter -> ئ
    text = re.sub("[\u0621\u0674](?=[\u0600-\u06FF])", "\u0626", text)
    return unicodedata.normalize("NFC", text)


def is_clean(word: str) -> bool:
    return all(ch in UYGHUR_LETTERS for ch in word)


def problem_letters(word: str) -> str:
    bad = sorted({ch for ch in word if ch not in UYGHUR_LETTERS})
    return " ".join(f"{ch}(U+{ord(ch):04X})" for ch in bad)


def main() -> None:
    ap = argparse.ArgumentParser(description="Build a Uyghur word-frequency list.")
    ap.add_argument("input", help="folder with text files")
    ap.add_argument("output", help="folder for the results")
    ap.add_argument("--min-count", type=int, default=2,
                    help="keep words seen at least this many times (default 2)")
    ap.add_argument("--min-length", type=int, default=1,
                    help="minimum word length in letters (default 1)")
    args = ap.parse_args()

    in_dir, out_dir = Path(args.input), Path(args.output)
    if not in_dir.is_dir():
        sys.exit(f"Input folder not found: {in_dir}")
    out_dir.mkdir(parents=True, exist_ok=True)

    counts: Counter = Counter()
    doc_freq: Counter = Counter()
    files = sorted(p for p in in_dir.rglob("*") if p.is_file() and p.suffix.lower() in FILE_TYPES)
    if not files:
        sys.exit(f"No text files ({', '.join(sorted(FILE_TYPES))}) found in {in_dir}")

    for i, path in enumerate(files, 1):
        words = [w for w in WORD_RE.findall(normalize(read_text(path)))
                 if len(w) >= args.min_length]
        counts.update(words)
        doc_freq.update(set(words))
        if i % 500 == 0 or i == len(files):
            print(f"  read {i}/{len(files)} files, {len(counts):,} different words so far")

    total = sum(counts.values())
    clean = [(w, c) for w, c in counts.most_common() if c >= args.min_count and is_clean(w)]
    dirty = [(w, c) for w, c in counts.most_common() if c >= args.min_count and not is_clean(w)]

    with open(out_dir / "wordlist.csv", "w", newline="", encoding="utf-8-sig") as f:
        wr = csv.writer(f)
        wr.writerow(["rank", "word", "count", "per_million", "documents"])
        for rank, (w, c) in enumerate(clean, 1):
            wr.writerow([rank, w, c, round(c * 1_000_000 / total, 2), doc_freq[w]])

    with open(out_dir / "words.txt", "w", encoding="utf-8") as f:
        f.write("\n".join(w for w, _ in clean) + "\n")

    with open(out_dir / "suspicious.csv", "w", newline="", encoding="utf-8-sig") as f:
        wr = csv.writer(f)
        wr.writerow(["word", "count", "documents", "non_uyghur_letters"])
        for w, c in dirty:
            wr.writerow([w, c, doc_freq[w], problem_letters(w)])

    summary = (
        f"Files read:                 {len(files):,}\n"
        f"Total words (tokens):       {total:,}\n"
        f"Different words (all):      {len(counts):,}\n"
        f"Clean words kept (>= {args.min_count}x):  {len(clean):,}\n"
        f"Suspicious words (>= {args.min_count}x):  {len(dirty):,}\n"
    )
    (out_dir / "summary.txt").write_text(summary, encoding="utf-8")
    print("\n" + summary + f"Results saved in: {out_dir.resolve()}")


if __name__ == "__main__":
    main()
