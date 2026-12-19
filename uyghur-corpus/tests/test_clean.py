"""Tests for the cleaning step (corpus/raw -> corpus/clean)."""

import json

import pytest

from uyghur_corpus.clean import (
    Settings, boilerplate_lines, clean_corpus, is_phone_number, remove_contacts, remove_lines,
)
from uyghur_corpus.config import load_config
from uyghur_corpus.html_text import extract
from uyghur_corpus.records import make_doc, read_jsonl, write_jsonl
from uyghur_corpus.textutil import normalize, uyghur_share, wordfreq


def run_clean(tmp_path, write_sources, docs_by_source, settings=Settings()):
    """Write raw files for each source and clean them; return (kept, removed, stats)."""
    entries = []
    for name, texts in docs_by_source.items():
        entries.append({"name": name, "type": "files", "path": ".", "license": "CC0"})
        docs = [make_doc(source=name, key=f"{name}-{i}", url=f"{name}/{i}.txt", title=None,
                         text=t, license="CC0", date=None) for i, t in enumerate(texts)]
        write_jsonl(tmp_path / "corpus" / "raw" / f"{name}.jsonl", docs)
    config = load_config(write_sources(entries))
    stats = clean_corpus(config, tmp_path / "corpus", settings, log=lambda *_: None)
    kept = {name: list(read_jsonl(tmp_path / "corpus" / "clean" / f"{name}.jsonl")) for name in docs_by_source}
    removed = [json.loads(l) for l in (tmp_path / "corpus" / "report" / "removed.jsonl").read_text("utf-8").splitlines()]
    return kept, removed, stats


# -- 1. normalization ------------------------------------------------------------

def test_normalize_is_the_word_list_scripts_own_function():
    assert normalize is wordfreq.normalize


@pytest.mark.parametrize("raw, expected", [
    ("ﺋﯘﻳﻐﯘﺭ", "ئۇيغۇر"),            # presentation forms from old software
    ("کىتاب", "كىتاب"),               # Persian kaf
    ("ئۇيـــغۇر", "ئۇيغۇر"),          # tatweel (kashida)
    ("كِتَاب", "كتاب"),                # harakat
    ("ءۇيغۇر", "ئۇيغۇر"),             # separate hamza before a letter
    ("ئۇيغۇر\u200cچە", "ئۇيغۇرچە"),   # zero-width non-joiner
])
def test_normalize_examples(raw, expected):
    assert normalize(raw) == expected


def test_cleaning_normalizes_the_text(tmp_path, write_sources, make_text):
    text = make_text(60, 1).replace("ك", "ک")
    kept, _, _ = run_clean(tmp_path, write_sources, {"a": [text]})
    assert "ک" not in kept["a"][0]["text"]
    assert "ك" in kept["a"][0]["text"]


# -- 2. HTML, menus, ads and boilerplate --------------------------------------------

def test_html_extraction_drops_menus_ads_and_scripts():
    html = """<html><head><title>ئۇيغۇر تىلى</title><script>var x = 1;</script>
      <style>p { color: red }</style></head>
      <body class="nav-open">
        <nav><a href="/a">باش بەت</a> <a href="/b">ھەققىدە</a></nav>
        <header class="site-header">تور بېكەت ماۋزۇسى</header>
        <div class="ad-banner">ئېلان: ئەرزان تېلېفون</div>
        <div id="cookie-consent">Cookie notice</div>
        <aside>يان تەرەپ</aside>
        <main><article><h1>ماقالە</h1><p>ئۇيغۇر تىلى گۈزەل تىل.</p><p>بىرىنچى<br>ئىككىنچى</p></article></main>
        <div role="navigation">menu</div>
        <footer>© 2026 ھەممە ھوقۇق</footer>
      </body></html>"""
    page = extract(html, base_url="https://example.org/x/")
    assert page.title == "ئۇيغۇر تىلى"
    assert page.text.split("\n") == ["ماقالە", "ئۇيغۇر تىلى گۈزەل تىل.", "بىرىنچى", "ئىككىنچى"]
    assert page.links == ["https://example.org/a", "https://example.org/b"]


def test_html_class_words_match_whole_words_only():
    # "header" and "ad" must not match inside "headline" or "reading".
    page = extract('<div class="headline reading">ئۇيغۇر</div><div class="ad">x</div>')
    assert page.text == "ئۇيغۇر"


def test_html_robots_meta():
    page = extract('<meta name="robots" content="noindex, nofollow"><p>x</p>')
    assert page.noindex and page.nofollow


def test_boilerplate_lines_found_across_documents(make_text):
    menu = "باش بەت | ھەققىدە | ئالاقە"
    texts = [f"{menu}\n{make_text(60, i)}\nئوقۇشنى داۋاملاشتۇرۇش" for i in range(10)]
    texts[0] += "\nبىر قېتىملا كۆرۈنگەن قۇر"
    found = boilerplate_lines(texts)
    assert found == {menu, "ئوقۇشنى داۋاملاشتۇرۇش"}
    cleaned, n = remove_lines(texts[0], found)
    assert n == 2 and menu not in cleaned and "بىر قېتىملا كۆرۈنگەن قۇر" in cleaned


def test_boilerplate_needs_thirty_percent_and_three_documents(make_text):
    line = "تەكرارلانغان قۇر"
    texts = [make_text(60, i) for i in range(20)]
    for i in range(5):  # 5 of 20 = 25% < 30%
        texts[i] += "\n" + line
    assert line not in boilerplate_lines(texts)
    texts[5] += "\n" + line  # 6 of 20 = 30%
    assert line in boilerplate_lines(texts)
    assert boilerplate_lines([line, line]) == set()  # fewer than 3 documents: never boilerplate


def test_boilerplate_is_removed_per_source(tmp_path, write_sources, make_text):
    footer = "© 2026 ئۇيغۇر تور بېكىتى"
    texts = [make_text(80, i) + "\n" + footer for i in range(4)]
    kept, _, stats = run_clean(tmp_path, write_sources, {"site": texts})
    assert all(footer not in d["text"] for d in kept["site"])
    assert stats["site"]["boilerplate_lines"] == 4


# -- 3. emails and phone numbers -------------------------------------------------------

@pytest.mark.parametrize("phone", [
    "+86 991 123 4567", "+86-991-1234567", "0991-1234567", "(0991) 123 4567", "13912345678",
    "0086 991 1234567", "+90 212 555 01 23", "۰۹۹۱-۱۲۳۴۵۶۷", "٠٩٩١١٢٣٤٥٦٧",
])
def test_phone_numbers_are_removed(phone):
    text, emails, phones = remove_contacts(f"تېلېفون نومۇرى {phone} بولىدۇ")
    assert phones == 1 and emails == 0
    assert text.split() == ["تېلېفون", "نومۇرى", "بولىدۇ"]


@pytest.mark.parametrize("not_phone", [
    "1983", "2026-12-19", "(1648 - 1649)", "6471 - 6472", "40", "978-7-228-12345-6", "1,234,567",
    "3.14159", "12345678",
])
def test_numbers_that_are_not_phone_numbers_are_kept(not_phone):
    text, _, phones = remove_contacts(f"سان {not_phone} بار")
    assert phones == 0 and not_phone in text


def test_emails_are_removed():
    text, emails, _ = remove_contacts("خەت: ali.wali+ug@example.co.uk ياكى info@idirak.com، رەھمەت")
    assert emails == 2
    assert "@" not in text and "رەھمەت" in text


def test_is_phone_number_edges():
    assert is_phone_number("+1 202 555 0123")
    assert not is_phone_number("12345")            # too short
    assert not is_phone_number("1234567890123456")  # too long


def test_contacts_are_removed_in_the_corpus(tmp_path, write_sources, make_text):
    text = make_text(60, 3) + "\nئالاقە: 0991-1234567 ياكى test@example.com"
    kept, _, stats = run_clean(tmp_path, write_sources, {"a": [text]})
    assert "0991" not in kept["a"][0]["text"] and "@" not in kept["a"][0]["text"]
    assert stats["a"]["phones_removed"] == 1 and stats["a"]["emails_removed"] == 1


# -- 4. length and share of Uyghur letters ---------------------------------------------

def test_documents_under_fifty_words_are_dropped(tmp_path, write_sources, make_text):
    kept, removed, _ = run_clean(tmp_path, write_sources, {"a": [make_text(49, 1), make_text(50, 2)]})
    assert len(kept["a"]) == 1 and len(kept["a"][0]["text"].split()) == 50
    assert [r["reason"] for r in removed] == ["too_short"] and removed[0]["words"] == 49


def test_word_minimum_counts_words_not_numbers_or_punctuation(tmp_path, write_sources, make_text):
    text = make_text(49, 1) + " 1983 , . ؟ - 2026"
    _, removed, _ = run_clean(tmp_path, write_sources, {"a": [text]})
    assert removed[0]["reason"] == "too_short"


def test_eighty_percent_uyghur_letters_is_the_line(tmp_path, write_sources):
    # Two-letter words: 80 Uyghur + 20 Latin = exactly 80% Uyghur letters.
    at_80 = " ".join(["ئا"] * 80 + ["ab"] * 20)
    at_79 = " ".join(["ئو"] * 79 + ["cd"] * 21)
    assert uyghur_share(at_80) == 0.8 and uyghur_share(at_79) == 0.79
    kept, removed, _ = run_clean(tmp_path, write_sources, {"a": [at_80, at_79]})
    assert len(kept["a"]) == 1 and kept["a"][0]["text"].startswith("ئا")
    assert removed[0]["reason"] == "not_uyghur" and removed[0]["uyghur_share"] == 0.79


def test_latin_and_cyrillic_uyghur_are_dropped_as_not_uyghur_script(tmp_path, write_sources):
    latin = " ".join(["uyghur tili güzel til"] * 20)
    cyrillic = " ".join(["уйғур тили гүзәл тил"] * 20)
    _, removed, _ = run_clean(tmp_path, write_sources, {"a": [latin, cyrillic]})
    assert [r["reason"] for r in removed] == ["not_uyghur", "not_uyghur"]


def test_digits_and_punctuation_do_not_lower_the_uyghur_share():
    assert uyghur_share("ئۇيغۇر 1983 ، . ( ) « » - 2026") == 1.0
    assert uyghur_share("") == 0.0


# -- 5 and 6. exact and near-duplicates -------------------------------------------------

def test_exact_duplicates_are_dropped_across_sources_keeping_the_first_source(tmp_path, write_sources, make_text):
    text = make_text(80, 7)
    spaced = text.replace(" ", "   ").replace("\n", " \n\n")  # same text, other spacing
    kept, removed, _ = run_clean(tmp_path, write_sources, {"first": [text], "second": [spaced]})
    assert len(kept["first"]) == 1 and kept["second"] == []
    assert removed[0]["reason"] == "exact_duplicate"
    assert removed[0]["duplicate_of"] == kept["first"][0]["id"]


def test_exact_duplicates_within_a_source(tmp_path, write_sources, make_text):
    text = make_text(80, 8)
    kept, removed, _ = run_clean(tmp_path, write_sources, {"a": [text, text, text]})
    assert len(kept["a"]) == 1 and [r["reason"] for r in removed] == ["exact_duplicate"] * 2


def test_near_duplicates_are_dropped(tmp_path, write_sources, make_text):
    original = make_text(300, 11).split()
    edited = list(original)
    for i in (40, 150, 260):  # three words changed out of 300
        edited[i] = "ئۆزگەرتىلگەن"
    kept, removed, _ = run_clean(tmp_path, write_sources, {"a": [" ".join(original), " ".join(edited)]})
    assert len(kept["a"]) == 1
    assert removed[0]["reason"] == "near_duplicate" and removed[0]["similarity"] >= 0.8
    assert removed[0]["duplicate_of"] == kept["a"][0]["id"]


def test_near_duplicate_with_text_added_at_the_end(tmp_path, write_sources, make_text):
    base = make_text(400, 12)
    longer = base + "\n" + make_text(30, 99)  # same article with a short extra paragraph
    kept, removed, _ = run_clean(tmp_path, write_sources, {"a": [base], "b": [longer]})
    assert kept["b"] == [] and removed[0]["reason"] == "near_duplicate"


def test_different_and_half_overlapping_documents_are_kept(tmp_path, write_sources, make_text):
    a = make_text(200, 21)
    b = make_text(200, 22)
    half = " ".join(a.split()[:100] + make_text(100, 23).split())  # shares half its text with a
    kept, removed, _ = run_clean(tmp_path, write_sources, {"x": [a, b, half]})
    assert len(kept["x"]) == 3 and removed == []


def test_many_documents_no_false_near_duplicates(tmp_path, write_sources, make_text):
    texts = [make_text(120, 1000 + i) for i in range(150)]
    kept, removed, _ = run_clean(tmp_path, write_sources, {"x": texts})
    assert len(kept["x"]) == 150 and removed == []


def test_near_duplicate_threshold_is_a_setting(tmp_path, write_sources, make_text):
    a = make_text(200, 31)
    b = " ".join(a.split()[:100] + make_text(100, 32).split())
    kept, removed, _ = run_clean(tmp_path, write_sources, {"x": [a, b]}, Settings(near_duplicate_threshold=0.3))
    assert len(kept["x"]) == 1 and removed[0]["reason"] == "near_duplicate"


# -- output ----------------------------------------------------------------------------

def test_clean_output_keeps_the_document_fields(tmp_path, write_sources, make_text):
    kept, _, stats = run_clean(tmp_path, write_sources, {"a": [make_text(60, 41)]})
    doc = kept["a"][0]
    assert set(doc) == {"id", "source", "url", "title", "text", "license", "date", "script"}
    assert doc["source"] == "a" and doc["license"] == "CC0" and doc["script"] == "arabic"
    assert stats["a"]["kept_documents"] == 1 and stats["a"]["kept_words"] == 60


def test_a_source_dropped_from_sources_yaml_leaves_the_clean_corpus(tmp_path, write_sources, make_text):
    run_clean(tmp_path, write_sources, {"a": [make_text(60, 51)], "b": [make_text(60, 52)]})
    assert (tmp_path / "corpus" / "clean" / "b.jsonl").exists()
    config = load_config(write_sources([{"name": "a", "type": "files", "path": ".", "license": "CC0"}]))
    clean_corpus(config, tmp_path / "corpus", log=lambda *_: None)
    assert not (tmp_path / "corpus" / "clean" / "b.jsonl").exists()


def test_copies_of_one_document_are_not_mistaken_for_boilerplate(make_text):
    # Three copies of one article and two other documents: the article's lines
    # are in 3 of 5 documents, but the copies count once, so nothing is boilerplate.
    article = make_text(100, 61)
    texts = [article, article, article.replace("\n", " \n"), make_text(100, 62), make_text(100, 63)]
    assert boilerplate_lines(texts) == set()
