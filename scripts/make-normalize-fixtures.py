#!/usr/bin/env python3
"""Write the normalize() parity fixtures from the word-list script itself.

Run:  python3 scripts/make-normalize-fixtures.py
It imports data/uyghur/uyghur_wordfreq.py and writes, for each sample, what
its normalize() returns. src/autocorrect/__tests__/normalize.test.js checks the
JavaScript port against this file.
"""
import importlib.util, json, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("wf", root / "data/uyghur/uyghur_wordfreq.py")
wf = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wf)

SAMPLES = [
    "ئۇيغۇر تىلى ناھايىتى گۈزەل تىل",                 # clean text stays as it is
    "\uFE8B\uFEEE\uFBE9\uFEE0\uFBFF",                    # presentation forms (old software)
    "ﻻ ﻼ ﺋﺎ",                                            # lam-alef ligatures
    "کىتاب ڪىتاب",                                       # Persian and swash kaf
    "أنا إلى آدەم",                                      # alefs with hamza or madda
    "خانۀ",                                              # heh with yeh above
    "كىـــتاب",                                          # tatweel
    "ك\u200Cى\u200Dتا\u200Bب\uFEFF",                    # zero-width marks and BOM
    "\u202Bئۇيغۇر\u202C \u2067تىل\u2069 \u200Fسۆز",     # direction marks
    "كِتَابٌ مُحَمَّدْ",                                # harakat
    "رحمٰن",                                             # superscript alef
    "ءۇيغۇر ٴۇيغۇر ء",                                  # lone hamza before a letter, and alone
    "بۇ 2026-يىلى، 15% ئاشتى. Uyghur OCR ۋە Уйғур!",    # digits, Latin, Cyrillic, punctuation
    "سۆز\nقۇر\tبەت  ئىككى",                             # line breaks, tabs, double spaces
    "ه ی ة",                                             # not Uyghur letters, but no safe fix
    "\u0627\u0653 \u0648\u0654 \u064A\u0654",            # combining madda and hamza (NFC)
]

out = [{"input": s, "expected": wf.normalize(s)} for s in SAMPLES]
target = root / "src/autocorrect/__tests__/normalize.fixtures.json"
target.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"wrote {len(out)} fixtures to {target.relative_to(root)}")
