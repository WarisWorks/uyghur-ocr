"""Take the readable text out of an HTML page, without menus, ads and scripts.

Used for local .html files and for crawled web pages. Whole elements are left
out when they are page furniture rather than content: <script>, <style>,
<nav>, <header>, <footer>, <aside>, <form> ..., ARIA navigation/banner roles,
and elements whose class or id names a menu, ad, banner, cookie notice, share
bar, sidebar and the like. Links are collected from the whole page (including
menus) so the crawler can follow them.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from urllib.parse import urljoin

SKIP_TAGS = {
    "script", "style", "noscript", "template", "svg", "math", "canvas",
    "nav", "header", "footer", "aside", "form", "iframe", "button", "select", "menu", "dialog",
}
BLOCK_TAGS = {
    "address", "article", "blockquote", "dd", "div", "dl", "dt", "figcaption", "figure",
    "h1", "h2", "h3", "h4", "h5", "h6", "li", "main", "ol", "p", "pre", "section",
    "table", "tbody", "td", "th", "thead", "tr", "ul", "title",
}
VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta",
    "param", "source", "track", "wbr",
}
#: Words in a class or id that mark page furniture (matched as whole words).
FURNITURE_WORDS = {
    "ad", "ads", "advert", "adverts", "advertisement", "adsbygoogle", "banner", "sponsor",
    "sponsored", "promo", "cookie", "cookies", "consent", "menu", "navbar", "nav", "navigation",
    "sidebar", "breadcrumb", "breadcrumbs", "share", "sharing", "social", "related", "popup",
    "modal", "newsletter", "subscribe", "footer", "header", "comments", "pagination", "pager",
    "widget", "toolbar", "skip",
}
FURNITURE_ROLES = {"navigation", "banner", "contentinfo", "complementary", "search", "menu", "menubar"}
#: Never skipped for their class or id: a body class like "nav-open" must not hide the page.
NEVER_SKIP = {"html", "body", "main", "article"}
DATE_META = {
    "article:published_time", "article:modified_time", "date", "dc.date", "dcterms.date",
    "dc.date.issued", "pubdate", "publishdate", "datepublished",
}
_WORD_SPLIT = re.compile(r"[\s_\-]+")
_DATE = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


@dataclass
class Page:
    title: str | None
    text: str
    links: list[str] = field(default_factory=list)
    date: str | None = None
    noindex: bool = False
    nofollow: bool = False


class _Extractor(HTMLParser):
    def __init__(self, base_url: str | None):
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.stack: list[str] = []
        self.skip_from = 0  # stack depth at which skipping started; 0 = not skipping
        self.parts: list[str] = []
        self.title_parts: list[str] = []
        self.h1_parts: list[str] = []
        self.links: list[str] = []
        self.date: str | None = None
        self.noindex = False
        self.nofollow = False

    # -- helpers -------------------------------------------------------
    def _is_furniture(self, tag: str, attrs: dict) -> bool:
        if tag in SKIP_TAGS:
            return True
        if tag in NEVER_SKIP:
            return False
        if "hidden" in attrs or (attrs.get("aria-hidden") or "").lower() == "true":
            return True
        if (attrs.get("role") or "").lower() in FURNITURE_ROLES:
            return True
        words = _WORD_SPLIT.split(f"{attrs.get('class') or ''} {attrs.get('id') or ''}".lower())
        return any(w in FURNITURE_WORDS for w in words if w)

    def _newline(self):
        if not self.skip_from:
            self.parts.append("\n")

    # -- parser callbacks ---------------------------------------------
    def handle_starttag(self, tag, attrs_list):
        attrs = {k.lower(): (v or "") for k, v in attrs_list}
        if tag == "a" and attrs.get("href") and self.base_url is not None:
            self.links.append(urljoin(self.base_url, attrs["href"].strip()))
        if tag == "meta":
            key = (attrs.get("name") or attrs.get("property") or attrs.get("itemprop") or "").lower()
            if key == "robots":
                content = attrs.get("content", "").lower()
                self.noindex = self.noindex or "noindex" in content or "none" in content
                self.nofollow = self.nofollow or "nofollow" in content or "none" in content
            elif key in DATE_META and not self.date:
                m = _DATE.search(attrs.get("content", ""))
                if m:
                    self.date = m.group(0)
        if tag in VOID_TAGS:
            if tag in ("br", "hr"):
                self._newline()
            return
        self.stack.append(tag)
        if not self.skip_from and self._is_furniture(tag, attrs):
            self.skip_from = len(self.stack)
        if tag in BLOCK_TAGS:
            self._newline()

    def handle_startendtag(self, tag, attrs):
        # <br/>, <div/> ...: treat as a start tag with no content.
        self.handle_starttag(tag, attrs)
        if tag not in VOID_TAGS:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in VOID_TAGS or tag not in self.stack:
            return
        while self.stack:
            if self.stack.pop() == tag:
                break
        if self.skip_from and len(self.stack) < self.skip_from:
            self.skip_from = 0
        if tag in BLOCK_TAGS:
            self._newline()

    def handle_data(self, data):
        if "title" in self.stack:
            self.title_parts.append(data)
            return
        if self.skip_from:
            return
        if "h1" in self.stack:
            self.h1_parts.append(data)
        self.parts.append(data)


def extract(html: str, base_url: str | None = None) -> Page:
    parser = _Extractor(base_url)
    parser.feed(html)
    parser.close()
    lines = [" ".join(line.split()) for line in "".join(parser.parts).split("\n")]
    text = "\n".join(line for line in lines if line)
    title = " ".join("".join(parser.title_parts).split()) or " ".join("".join(parser.h1_parts).split()) or None
    links = list(dict.fromkeys(parser.links))
    return Page(title=title, text=text, links=links, date=parser.date,
                noindex=parser.noindex, nofollow=parser.nofollow)
