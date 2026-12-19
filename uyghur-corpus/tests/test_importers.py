"""Importers: local files, .po files and the configuration that controls them."""

import zipfile

import pytest

from uyghur_corpus.config import ConfigError, load_config
from uyghur_corpus.importers.files import import_files
from uyghur_corpus.importers.po import clean_translation, header_fields, import_po, parse_po

PO = r'''# Uyghur translation
msgid ""
msgstr ""
"Language: ug\n"
"PO-Revision-Date: 2014-03-05 12:00+0800\n"
"Content-Type: text/plain; charset=UTF-8\n"

#: src/main.c:10
msgid "_File"
msgstr "_ھۆججەت"

#, fuzzy
msgid "Unchecked"
msgstr "تەكشۈرۈلمىگەن"

msgid "Untranslated"
msgstr ""

#, c-format
msgid "Open %s in %d windows"
msgstr "%s نى %d كۆزنەكتە ئېچىش"

msgid "One file"
msgid_plural "%d files"
msgstr[0] "بىر ھۆججەت"
msgstr[1] "%d ھۆججەت"

msgid "Line one\n"
"line two"
msgstr "بىرىنچى قۇر\n"
"ئىككىنچى \"قۇر\""

msgctxt "menu"
msgid "<b>Bold</b> {name}"
msgstr "<b>توم</b> {name} &Save"

#~ msgid "Old"
#~ msgstr "كونا"
'''


def test_parse_po_entries():
    entries = parse_po(PO)
    assert header_fields(entries)["language"] == "ug"
    by_id = {e.msgid: e for e in entries}
    assert by_id["Unchecked"].fuzzy
    assert by_id["One file"].msgstr == ["بىر ھۆججەت", "%d ھۆججەت"]
    assert by_id["Line one\nline two"].msgstr == ['بىرىنچى قۇر\nئىككىنچى "قۇر"']
    assert by_id["<b>Bold</b> {name}"].msgctxt == "menu"
    assert any(e.obsolete for e in entries)


def test_clean_translation_drops_accelerators_placeholders_and_markup():
    assert clean_translation("_ھۆججەت") == "ھۆججەت"
    assert clean_translation("%s نى %d كۆزنەكتە ئېچىش") == "نى كۆزنەكتە ئېچىش"
    assert clean_translation("%(count)s ھۆججەت ${HOME} {0}") == "ھۆججەت"
    assert clean_translation("<b>توم</b> &Save") == "توم Save"
    assert clean_translation("snake_case & co") == "snake_case & co"


def test_import_po_keeps_translated_checked_entries(tmp_path):
    (tmp_path / "po").mkdir()
    (tmp_path / "po" / "app.po").write_text(PO, encoding="utf-8")
    (tmp_path / "po" / "fr.po").write_text('msgid ""\nmsgstr "Language: fr\\n"\n\nmsgid "a"\nmsgstr "b"\n', encoding="utf-8")
    config = load_config(_yaml(tmp_path, "- {name: ubuntu, type: po, path: po, license: GPL-2.0}"))
    docs, skipped = import_po(config.sources[0], log=lambda *_: None)
    assert len(docs) == 1
    doc = docs[0]
    assert doc["text"].split("\n") == [
        "ھۆججەت", "نى كۆزنەكتە ئېچىش", "بىر ھۆججەت", "ھۆججەت", "بىرىنچى قۇر ئىككىنچى \"قۇر\"", "توم Save",
    ]
    assert "تەكشۈرۈلمىگەن" not in doc["text"] and "كونا" not in doc["text"]
    assert doc["date"] == "2014-03-05" and doc["license"] == "GPL-2.0" and doc["title"] == "app.po"
    assert skipped == [{"path": "fr.po", "reason": "Language: fr, not Uyghur"}]


def _yaml(tmp_path, *items):
    path = tmp_path / "sources.yaml"
    path.write_text("sources:\n" + "\n".join("  " + i for i in items) + "\n", encoding="utf-8")
    return path


def _docx(path, paragraphs, title=None):
    w = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    body = "".join(f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>" for p in paragraphs)
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("word/document.xml", f'<w:document xmlns:w="{w}"><w:body>{body}'
                   f'<w:tbl><w:tr><w:tc><w:p><w:r><w:t>جەدۋەل</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>')
        if title:
            z.writestr("docProps/core.xml",
                       '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
                       'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/">'
                       f'<dc:title>{title}</dc:title><dcterms:created>2020-05-06T00:00:00Z</dcterms:created></cp:coreProperties>')


def test_import_files_reads_every_type(tmp_path):
    from pypdf import PdfWriter

    folder = tmp_path / "texts"
    (folder / "sub").mkdir(parents=True)
    (folder / ".git").mkdir()
    (folder / "a.txt").write_text("ئۇيغۇر تىلى", encoding="utf-8")
    (folder / "b.txt").write_bytes("كىتاب".encode("cp1256", errors="ignore") or b"x")
    (folder / "sub" / "c.md").write_text("# ماۋزۇ\n\n**توم** [ئۇلىنىش](http://x)\n\n- تىزىملىك\n", encoding="utf-8")
    (folder / "sub" / "d.html").write_text("<title>بەت</title><nav>تىزىملىك</nav><p>مەزمۇن</p>", encoding="utf-8")
    _docx(folder / "e.docx", ["بىرىنچى ئابزاس", "ئىككىنچى ئابزاس"], title="ھۆججەت")
    w = PdfWriter()
    w.add_blank_page(595, 842)
    with open(folder / "scan.pdf", "wb") as f:
        w.write(f)
    (folder / "broken.docx").write_bytes(b"not a zip")
    (folder / "notes.odt").write_text("ignored", encoding="utf-8")
    (folder / ".git" / "x.txt").write_text("hidden", encoding="utf-8")

    config = load_config(_yaml(tmp_path, "- {name: local, type: files, path: texts, license: CC-BY-4.0}"))
    docs, skipped = import_files(config.sources[0], log=lambda *_: None)
    by_url = {d["url"]: d for d in docs}
    assert set(by_url) == {"a.txt", "b.txt", "sub/c.md", "sub/d.html", "e.docx"}
    assert by_url["a.txt"]["text"] == "ئۇيغۇر تىلى" and by_url["a.txt"]["script"] == "arabic"
    assert by_url["sub/c.md"]["title"] == "ماۋزۇ"
    assert by_url["sub/c.md"]["text"].split() == ["ماۋزۇ", "توم", "ئۇلىنىش", "تىزىملىك"]
    assert by_url["sub/d.html"]["text"] == "مەزمۇن" and by_url["sub/d.html"]["title"] == "بەت"
    assert by_url["e.docx"]["text"].split("\n") == ["بىرىنچى ئابزاس", "ئىككىنچى ئابزاس", "جەدۋەل"]
    assert by_url["e.docx"]["title"] == "ھۆججەت" and by_url["e.docx"]["date"] == "2020-05-06"
    reasons = {s["path"]: s["reason"] for s in skipped}
    assert reasons["scan.pdf"].startswith("no text layer")
    assert reasons["broken.docx"].startswith("not a readable .docx")
    assert all(d["id"].startswith("local:") for d in docs)
    # Stable ids: importing again gives the same ids.
    again, _ = import_files(config.sources[0], log=lambda *_: None)
    assert [d["id"] for d in again] == [d["id"] for d in docs]


def test_missing_folder_is_reported_not_fatal(tmp_path):
    config = load_config(_yaml(tmp_path, "- {name: gone, type: files, path: nowhere, license: CC0}"))
    docs, skipped = import_files(config.sources[0], log=lambda *_: None)
    assert docs == [] and skipped[0]["reason"] == "folder not found"


@pytest.mark.parametrize("item, message", [
    ("- {name: Bad Name, type: files, path: x, license: CC0}", "lowercase"),
    ("- {name: a, type: ftp, path: x, license: CC0}", "type must be"),
    ("- {name: a, type: files, path: x}", "license is required"),
    ("- {name: a, type: files, license: CC0}", "path is required"),
    ("- {name: a, type: website, url: example.org, license: CC0}", "url must start"),
    ("- {name: a, type: website, url: 'https://x.org', license: CC0, allowed: 'yes'}", "true or false"),
])
def test_config_errors(tmp_path, item, message):
    with pytest.raises(ConfigError, match=message):
        load_config(_yaml(tmp_path, item))


def test_config_duplicate_names_and_defaults(tmp_path):
    with pytest.raises(ConfigError, match="used twice"):
        load_config(_yaml(tmp_path, "- {name: a, type: files, path: x, license: CC0}",
                          "- {name: a, type: po, path: y, license: CC0}"))
    config = load_config(_yaml(tmp_path, "- {name: w, type: website, url: 'https://x.org/', license: CC0, delay: 0.5}"))
    site = config.sources[0]
    assert site.allowed is False and site.delay == 2.0  # never faster than one request per 2 s
