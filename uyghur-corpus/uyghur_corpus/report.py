"""corpus/report/report.md and report.json: what is in the corpus and what was removed."""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

from .clean import REASONS
from .config import Config
from .state import load_state

REASON_LABELS = {
    "too_short": "Under the word minimum",
    "not_uyghur": "Too few Uyghur letters",
    "exact_duplicate": "Exact duplicate",
    "near_duplicate": "Near-duplicate",
}


def build_report(config: Config, corpus_dir: Path) -> dict:
    corpus_dir = Path(corpus_dir)
    state = load_state(corpus_dir)
    clean = state.get("clean") or {}
    clean_sources = clean.get("sources", {})
    rows = []
    for src in config.sources:
        imported = state.get("sources", {}).get(src.name, {})
        c = clean_sources.get(src.name, {})
        rows.append({
            "source": src.name,
            "type": src.type,
            "license": src.license,
            "imported_at": imported.get("imported_at"),
            "skipped_files": imported.get("skipped", []),
            "raw_documents": c.get("raw_documents", imported.get("documents")),
            "raw_words": c.get("raw_words"),
            "kept_documents": c.get("kept_documents"),
            "kept_words": c.get("kept_words"),
            "removed": c.get("removed", {}),
            "boilerplate_lines": c.get("boilerplate_lines"),
            "emails_removed": c.get("emails_removed"),
            "phones_removed": c.get("phones_removed"),
            "cleaned": bool(c.get("imported")),
        })
    raw_dir = corpus_dir / "raw"
    orphans = sorted(p.stem for p in raw_dir.glob("*.jsonl") if p.stem not in config.names) if raw_dir.is_dir() else []

    def total(key):
        return sum((r[key] or 0) for r in rows if r["cleaned"])

    removed_total = Counter()
    for r in rows:
        removed_total.update(r["removed"])
    return {
        "cleaned_at": clean.get("at"),
        "settings": clean.get("settings"),
        "sources": rows,
        "totals": {
            "raw_documents": total("raw_documents"),
            "raw_words": total("raw_words"),
            "kept_documents": total("kept_documents"),
            "kept_words": total("kept_words"),
            "removed": {k: removed_total.get(k, 0) for k in REASONS},
        },
        "raw_files_not_in_sources_yaml": orphans,
        "build": state.get("build"),
    }


def _n(value) -> str:
    return "–" if value is None else f"{value:,}"


def render_markdown(report: dict) -> str:
    s = report.get("settings") or {}
    lines = ["# Uyghur corpus report", ""]
    if not report["cleaned_at"]:
        lines += ["The corpus has not been cleaned yet. Run `import`, then `clean`.", ""]
    else:
        lines += [
            f"Cleaned {report['cleaned_at']}. Rules: at least {s.get('min_words')} words, "
            f"at least {round(100 * s.get('min_uyghur_share', 0))}% Uyghur letters, "
            f"near-duplicates at Jaccard ≥ {s.get('near_duplicate_threshold')} on word "
            f"{s.get('shingle_words')}-grams, boilerplate lines in ≥ "
            f"{round(100 * s.get('boilerplate_share', 0))}% of a source's documents.",
            "",
        ]
    lines += [
        "## Per source",
        "",
        "| Source | Licence | Documents in | Documents kept | Words in | Words kept | "
        + " | ".join(REASON_LABELS[r] for r in REASONS) + " |",
        "|---|---|--:|--:|--:|--:|" + "--:|" * len(REASONS),
    ]
    for r in report["sources"]:
        if not r["cleaned"]:
            lines.append(f"| {r['source']} | {r['license']} | not imported or not cleaned yet | | | |" + " |" * len(REASONS))
            continue
        lines.append(
            f"| {r['source']} | {r['license']} | {_n(r['raw_documents'])} | {_n(r['kept_documents'])} | "
            f"{_n(r['raw_words'])} | {_n(r['kept_words'])} | "
            + " | ".join(_n(r["removed"].get(k, 0)) for k in REASONS) + " |"
        )
    t = report["totals"]
    lines.append(
        f"| **Total** | | {_n(t['raw_documents'])} | {_n(t['kept_documents'])} | {_n(t['raw_words'])} | "
        f"{_n(t['kept_words'])} | " + " | ".join(_n(t["removed"][k]) for k in REASONS) + " |"
    )

    lines += ["", "## Text removed inside kept and dropped documents", "",
              "| Source | Boilerplate lines | Emails | Phone numbers |", "|---|--:|--:|--:|"]
    for r in report["sources"]:
        if r["cleaned"]:
            lines.append(f"| {r['source']} | {_n(r['boilerplate_lines'])} | {_n(r['emails_removed'])} | {_n(r['phones_removed'])} |")

    skipped = [(r["source"], f) for r in report["sources"] for f in r["skipped_files"]]
    lines += ["", "## Files not imported", ""]
    if skipped:
        lines += ["| Source | File or URL | Reason |", "|---|---|---|"]
        lines += [f"| {src} | `{f['path']}` | {f['reason']} |" for src, f in skipped]
    else:
        lines.append("None.")

    if report["raw_files_not_in_sources_yaml"]:
        lines += ["", "## Imported data with no entry in sources.yaml", "",
                  "These raw files are left out of the clean corpus. Delete them with "
                  "`remove-source NAME`:", ""]
        lines += [f"- `{name}`" for name in report["raw_files_not_in_sources_yaml"]]

    lines += ["", "Every removed document and the reason: `corpus/report/removed.jsonl`.", ""]
    if report.get("build"):
        b = report["build"]
        lines += [f"Word list last built {b['at']} (min count {b['min_count']}"
                  + (", app lexicon updated" if b.get("lexicon") else "") + ")."]
    return "\n".join(lines) + "\n"


def write_report(config: Config, corpus_dir: Path, log=print) -> dict:
    report = build_report(config, corpus_dir)
    out = Path(corpus_dir) / "report"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (out / "report.md").write_text(render_markdown(report), encoding="utf-8")
    t = report["totals"]
    log(f"Report: {_n(t['kept_documents'])} documents and {_n(t['kept_words'])} words kept "
        f"of {_n(t['raw_documents'])} documents and {_n(t['raw_words'])} words "
        f"-> {out / 'report.md'}")
    return report
