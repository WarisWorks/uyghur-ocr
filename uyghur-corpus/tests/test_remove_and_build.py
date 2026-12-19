"""remove-source and build, run through the command line."""

import csv
import shutil
from pathlib import Path

import pytest

from uyghur_corpus.cli import main
from uyghur_corpus.records import read_jsonl
from uyghur_corpus.remove import RemoveError, remove_yaml_entry
from uyghur_corpus.textutil import REPO_ROOT

YAML = """# My sources
sources:
  # Books I scanned
  - name: books
    type: files
    path: books   # local folder
    license: CC-BY-4.0

  - name: mirror
    type: files
    path: mirror
    license: "CC0"
  # Translations
  - type: po
    name: ubuntu
    path: po
    license: GPL-2.0
"""


def test_remove_yaml_entry_keeps_comments_and_other_entries():
    out = remove_yaml_entry(YAML, "mirror")
    assert "mirror" not in out
    assert "# Books I scanned" in out and "# local folder" in out and "# Translations" in out
    assert "name: books" in out and "name: ubuntu" in out
    out = remove_yaml_entry(YAML, "ubuntu")  # name not on the "- " line
    assert "ubuntu" not in out and "# Translations" in out and "name: mirror" in out
    with pytest.raises(RemoveError):
        remove_yaml_entry(YAML, "nothing")


def _project(tmp_path, make_text):
    (tmp_path / "books").mkdir()
    (tmp_path / "mirror").mkdir()
    (tmp_path / "po").mkdir()
    article = make_text(200, 1)
    (tmp_path / "books" / "a.txt").write_text(article, encoding="utf-8")
    (tmp_path / "books" / "b.txt").write_text(make_text(120, 2), encoding="utf-8")
    words = article.split()
    words[10] = "ئۆزگەرتىلگەن"
    (tmp_path / "mirror" / "a-copy.txt").write_text(" ".join(words), encoding="utf-8")  # near-duplicate of books/a
    (tmp_path / "mirror" / "own.txt").write_text(make_text(90, 3), encoding="utf-8")
    po_lines = "\n\n".join(f'msgid "s{i}"\nmsgstr "{make_text(8, 100 + i)}"' for i in range(10))
    (tmp_path / "po" / "app.po").write_text('msgid ""\nmsgstr "Language: ug\\n"\n\n' + po_lines, encoding="utf-8")
    (tmp_path / "sources.yaml").write_text(YAML, encoding="utf-8")
    return tmp_path / "sources.yaml"


def test_run_then_remove_source_restores_documents_it_had_duplicated(tmp_path, make_text, capsys):
    config = _project(tmp_path, make_text)
    corpus = tmp_path / "corpus"
    assert main(["--config", str(config), "run"]) == 0
    mirror = list(read_jsonl(corpus / "clean" / "mirror.jsonl"))
    assert [d["url"] for d in mirror] == ["own.txt"]  # a-copy.txt dropped as near-duplicate of books/a.txt
    report = (corpus / "report" / "report.md").read_text(encoding="utf-8")
    assert "| mirror | CC0 | 2 | 1 |" in report

    assert main(["--config", str(config), "remove-source", "books", "--yes"]) == 0
    assert not (corpus / "raw" / "books.jsonl").exists() and not (corpus / "clean" / "books.jsonl").exists()
    assert "name: books" not in config.read_text(encoding="utf-8")
    assert "# My sources" in config.read_text(encoding="utf-8")
    mirror = list(read_jsonl(corpus / "clean" / "mirror.jsonl"))
    assert sorted(d["url"] for d in mirror) == ["a-copy.txt", "own.txt"]  # back, now that books is gone
    assert "books" not in (corpus / "report" / "report.md").read_text(encoding="utf-8")


def test_remove_source_asks_first(tmp_path, make_text, monkeypatch):
    config = _project(tmp_path, make_text)
    main(["--config", str(config), "run"])
    monkeypatch.setattr("builtins.input", lambda _: "n")
    assert main(["--config", str(config), "remove-source", "books"]) == 1
    assert (tmp_path / "corpus" / "raw" / "books.jsonl").exists()


def test_build_copies_the_word_list_into_the_ocr_project(tmp_path, make_text):
    config = _project(tmp_path, make_text)
    ocr = tmp_path / "ocr"
    main(["--config", str(config), "run"])
    assert main(["--config", str(config), "build", "--min-count", "2", "--ocr-project", str(ocr)]) == 0
    target = ocr / "data" / "uyghur" / "wordlist"
    for name in ("words.txt", "wordlist.csv", "suspicious.csv", "summary.txt", "SOURCES.txt"):
        assert (target / name).is_file(), name
    words = (target / "words.txt").read_text(encoding="utf-8").split()
    assert len(words) > 20 and "ئائىلە" in words
    rows = list(csv.DictReader(open(target / "wordlist.csv", encoding="utf-8-sig")))
    assert int(rows[0]["count"]) >= int(rows[-1]["count"])
    assert "books (files): CC-BY-4.0" in (target / "SOURCES.txt").read_text(encoding="utf-8")
    assert not (ocr / "public" / "lexicon" / "ug-wiki.tsv").exists()  # the app's list only changes with --lexicon


@pytest.mark.skipif(shutil.which("node") is None, reason="node is needed for scripts/clean-lexicon.mjs")
def test_build_lexicon_applies_the_apps_own_filters(tmp_path, make_text):
    config = _project(tmp_path, make_text)
    excluded = "\u0634\u0649\u0646\u062c\u0627\u06ad"  # the region name the project leaves out
    (tmp_path / "books" / "c.txt").write_text((make_text(60, 9) + f" {excluded} ") * 3, encoding="utf-8")
    ocr = tmp_path / "ocr"
    shutil.copytree(REPO_ROOT / "scripts", ocr / "scripts", ignore=shutil.ignore_patterns("*.py"))
    main(["--config", str(config), "run"])
    assert main(["--config", str(config), "build", "--min-count", "2", "--lexicon", "--ocr-project", str(ocr)]) == 0
    tsv = (ocr / "public" / "lexicon" / "ug-wiki.tsv").read_text(encoding="utf-8").splitlines()
    words = [line.split("\t")[0] for line in tsv]
    assert words and excluded not in words and all(len(w) >= 2 for w in words)
    counts = [int(line.split("\t")[1]) for line in tsv]
    assert counts == sorted(counts, reverse=True) and min(counts) >= 2
    assert "build --lexicon" in (ocr / "public" / "lexicon" / "ATTRIBUTION.txt").read_text(encoding="utf-8")


def test_remove_source_rebuilds_an_existing_word_list(tmp_path, make_text):
    config = _project(tmp_path, make_text)
    ocr = tmp_path / "ocr"
    main(["--config", str(config), "run"])
    main(["--config", str(config), "build", "--min-count", "1", "--ocr-project", str(ocr)])
    before = (ocr / "data" / "uyghur" / "wordlist" / "SOURCES.txt").read_text(encoding="utf-8")
    assert "books" in before
    main(["--config", str(config), "remove-source", "books", "--yes"])
    after = (ocr / "data" / "uyghur" / "wordlist" / "SOURCES.txt").read_text(encoding="utf-8")
    assert "books" not in after and "mirror" in after


def test_build_on_an_empty_corpus_is_an_error(tmp_path, make_text, capsys):
    config = _project(tmp_path, make_text)
    assert main(["--config", str(config), "build", "--ocr-project", str(tmp_path / "ocr")]) == 2
    assert "empty" in capsys.readouterr().err
