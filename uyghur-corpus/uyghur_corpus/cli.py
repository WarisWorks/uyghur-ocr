"""Command line: python3 -m uyghur_corpus <command>.

  import [NAME ...]        read the sources in sources.yaml into corpus/raw/
  clean                    corpus/raw/ -> corpus/clean/ (all sources together)
  report                   write corpus/report/report.md and report.json
  run [NAME ...]           import, clean and report in one go
  remove-source NAME       delete one source everywhere, then clean and report again
  build [--lexicon]        word list from corpus/clean -> the OCR project
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .build import BuildError, build
from .clean import Settings, clean_corpus
from .config import ConfigError, load_config
from .importers import import_source
from .records import write_jsonl
from .remove import RemoveError, remove_from_sources_yaml, remove_source_data
from .report import write_report
from .state import load_state, now, save_state
from .textutil import REPO_ROOT, word_count


def _parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="python3 -m uyghur_corpus", description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--config", default="sources.yaml", help="the source list (default: sources.yaml)")
    p.add_argument("--corpus", default=None, help="corpus folder (default: corpus/ next to the config file)")
    sub = p.add_subparsers(dest="command", required=True)

    imp = sub.add_parser("import", help="read sources into corpus/raw/")
    imp.add_argument("names", nargs="*", help="only these sources (default: all)")

    cl = sub.add_parser("clean", help="clean corpus/raw/ into corpus/clean/")
    _clean_options(cl)

    sub.add_parser("report", help="write the report")

    run = sub.add_parser("run", help="import, clean and report")
    run.add_argument("names", nargs="*", help="only import these sources (all are cleaned)")
    _clean_options(run)

    rm = sub.add_parser("remove-source", help="delete one source everywhere")
    rm.add_argument("name")
    rm.add_argument("--yes", action="store_true", help="do not ask for confirmation")

    b = sub.add_parser("build", help="build the word list and copy it to the OCR project")
    b.add_argument("--min-count", type=int, default=3, help="keep words seen at least this often (default 3)")
    b.add_argument("--lexicon", action="store_true",
                   help="also replace public/lexicon/ug-wiki.tsv, the list the app loads")
    b.add_argument("--max-words", type=int, default=60000, help="lexicon size limit (default 60000)")
    b.add_argument("--ocr-project", default=str(REPO_ROOT), help="path of the uyghur-ocr checkout")
    return p


def _clean_options(p):
    d = Settings()
    p.add_argument("--min-words", type=int, default=d.min_words)
    p.add_argument("--min-uyghur", type=float, default=d.min_uyghur_share,
                   help="minimum share of Uyghur letters, 0-1 (default 0.8)")
    p.add_argument("--near-duplicate", type=float, default=d.near_duplicate_threshold,
                   help="Jaccard similarity that counts as a near-duplicate (default 0.8)")


def _settings(args) -> Settings:
    return Settings(min_words=args.min_words, min_uyghur_share=args.min_uyghur,
                    near_duplicate_threshold=args.near_duplicate)


def cmd_import(config, corpus_dir: Path, names: list[str]) -> None:
    unknown = [n for n in names if not config.get(n)]
    if unknown:
        raise ConfigError(f"not in {config.path.name}: {', '.join(unknown)}")
    state = load_state(corpus_dir)
    for src in config.sources:
        if names and src.name not in names:
            continue
        print(f"Importing {src.name} ({src.type})")
        docs, skipped = import_source(src, print)
        write_jsonl(corpus_dir / "raw" / f"{src.name}.jsonl", docs)
        state.setdefault("sources", {})[src.name] = {
            "imported_at": now(), "documents": len(docs),
            "words": sum(word_count(d["text"] or "") for d in docs), "skipped": skipped,
        }
        save_state(corpus_dir, state)


def cmd_remove(config, corpus_dir: Path, name: str, yes: bool) -> int:
    listed = config.get(name) is not None
    has_data = any((corpus_dir / sub / f"{name}.jsonl").exists() for sub in ("raw", "clean"))
    if not listed and not has_data:
        print(f"No source named {name!r} in {config.path.name} or in {corpus_dir}.")
        return 1
    if not yes:
        answer = input(f"Delete source {name!r}: its imported and cleaned files"
                       + (f" and its entry in {config.path.name}" if listed else "") + "? [y/N] ")
        if answer.strip().lower() not in ("y", "yes"):
            print("Nothing deleted.")
            return 1
    deleted = remove_source_data(corpus_dir, name)
    if listed and remove_from_sources_yaml(config.path, name):
        deleted.append(f"{config.path.name} entry")
    print("Deleted: " + (", ".join(deleted) or "nothing"))

    config = load_config(config.path)
    state = load_state(corpus_dir)
    settings = Settings(**state["clean"]["settings"]) if state.get("clean") else Settings()
    print("Cleaning again without it")
    clean_corpus(config, corpus_dir, settings)
    write_report(config, corpus_dir)
    previous = state.get("build")
    if previous:
        print("Rebuilding the word list without it")
        build(config, corpus_dir, ocr_root=Path(previous.get("ocr_root", REPO_ROOT)),
              min_count=previous["min_count"], lexicon=previous.get("lexicon", False),
              max_words=previous.get("max_words", 60000))
    return 0


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        config = load_config(Path(args.config))
        corpus_dir = Path(args.corpus) if args.corpus else config.path.resolve().parent / "corpus"
        if args.command == "import":
            cmd_import(config, corpus_dir, args.names)
        elif args.command == "clean":
            print("Cleaning")
            clean_corpus(config, corpus_dir, _settings(args))
            write_report(config, corpus_dir)
        elif args.command == "report":
            write_report(config, corpus_dir)
        elif args.command == "run":
            cmd_import(config, corpus_dir, args.names)
            print("Cleaning")
            clean_corpus(config, corpus_dir, _settings(args))
            write_report(config, corpus_dir)
        elif args.command == "remove-source":
            return cmd_remove(config, corpus_dir, args.name, args.yes)
        elif args.command == "build":
            print("Building the word list")
            build(config, corpus_dir, ocr_root=Path(args.ocr_project), min_count=args.min_count,
                  lexicon=args.lexicon, max_words=args.max_words)
    except (ConfigError, RemoveError, BuildError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 2
    return 0
