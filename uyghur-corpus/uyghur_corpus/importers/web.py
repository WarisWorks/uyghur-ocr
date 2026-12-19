"""Crawl a website listed in sources.yaml, politely.

Rules, enforced in code whatever sources.yaml says:
  * nothing is fetched unless the source has `allowed: true`;
  * robots.txt is read first and obeyed (including Crawl-delay, when longer);
    if robots.txt cannot be fetched because of a server or network error,
    the site is not crawled;
  * at least 2 seconds pass between any two requests, robots.txt included;
  * only pages on the same host (and under `include`, if given) are followed;
  * pages marked <meta name="robots" content="noindex"> are not kept, and
    "nofollow" pages' links are not followed;
  * at most `max_pages` pages are fetched.
"""

from __future__ import annotations

import time
import urllib.error
import urllib.request
from collections import deque
from dataclasses import dataclass
from email.utils import parsedate_to_datetime
from urllib.parse import urldefrag, urljoin, urlparse
from urllib.robotparser import RobotFileParser

from .. import __version__
from ..config import MIN_DELAY_SECONDS, Source
from ..html_text import extract as extract_html
from ..records import make_doc

USER_AGENT = f"uyghur-corpus/{__version__} (+https://github.com/WarisWorks/uyghur-ocr)"
MAX_BYTES = 5 * 1024 * 1024


@dataclass
class Response:
    status: int
    url: str
    content_type: str
    body: bytes
    headers: dict


def http_get(url: str, timeout: float = 30.0) -> Response:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html,*/*;q=0.5"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read(MAX_BYTES + 1)[:MAX_BYTES]
            headers = {k.lower(): v for k, v in resp.headers.items()}
            return Response(resp.status, resp.geturl(), headers.get("content-type", ""), body, headers)
    except urllib.error.HTTPError as e:
        return Response(e.code, url, "", b"", {})


class Throttle:
    """Makes sure at least `delay` seconds pass between the starts of two requests."""

    def __init__(self, delay: float, clock=time.monotonic, sleep=time.sleep):
        self.delay = max(MIN_DELAY_SECONDS, delay)
        self.clock, self.sleep = clock, sleep
        self.last: float | None = None

    def wait(self):
        if self.last is not None:
            remaining = self.last + self.delay - self.clock()
            if remaining > 0:
                self.sleep(remaining)
        self.last = self.clock()


def _decode(resp: Response) -> str:
    charset = None
    for part in resp.content_type.split(";"):
        key, _, value = part.strip().partition("=")
        if key.lower() == "charset" and value:
            charset = value.strip("'\"")
    for enc in (charset, "utf-8"):
        if enc:
            try:
                return resp.body.decode(enc)
            except (LookupError, UnicodeDecodeError):
                continue
    return resp.body.decode("utf-8", errors="replace")


def _header_date(headers: dict) -> str | None:
    value = headers.get("last-modified")
    if not value:
        return None
    try:
        return parsedate_to_datetime(value).date().isoformat()
    except (TypeError, ValueError):
        return None


def crawl(source: Source, log, fetch=http_get, clock=time.monotonic, sleep=time.sleep) -> tuple[list[dict], list[dict]]:
    if not source.allowed:
        log(f"  {source.name}: skipped, website is not marked 'allowed: true' in sources.yaml")
        return [], [{"path": source.url, "reason": "website not marked allowed: true"}]

    start = urldefrag(source.url)[0]
    host = urlparse(start).netloc.lower()
    include = source.include or ""
    throttle = Throttle(source.delay, clock=clock, sleep=sleep)
    skipped: list[dict] = []

    def get(url: str) -> Response | None:
        throttle.wait()
        try:
            return fetch(url)
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            skipped.append({"path": url, "reason": f"network error ({e.__class__.__name__})"})
            return None

    # robots.txt first.
    robots_url = urljoin(start, "/robots.txt")
    robots = RobotFileParser(robots_url)
    resp = get(robots_url)
    if resp is None or resp.status >= 500:
        log(f"  {source.name}: robots.txt could not be read; not crawling")
        return [], skipped + [{"path": robots_url, "reason": "robots.txt unavailable; site not crawled"}]
    if resp.status in (401, 403):
        robots.disallow_all = True
    elif resp.status >= 400:
        robots.allow_all = True
    else:
        robots.parse(_decode(resp).splitlines())
    crawl_delay = robots.crawl_delay(USER_AGENT)
    if crawl_delay:
        throttle.delay = max(throttle.delay, float(crawl_delay))

    def in_scope(url: str) -> bool:
        parts = urlparse(url)
        return (parts.scheme in ("http", "https") and parts.netloc.lower() == host
                and parts.path.startswith(include or "/"))

    queue, seen = deque([start]), {start}
    docs: list[dict] = []
    fetched = 0
    while queue and fetched < source.max_pages:
        url = queue.popleft()
        if not robots.can_fetch(USER_AGENT, url):
            skipped.append({"path": url, "reason": "disallowed by robots.txt"})
            continue
        resp = get(url)
        fetched += 1
        if resp is None:
            continue
        if resp.status != 200:
            skipped.append({"path": url, "reason": f"HTTP {resp.status}"})
            continue
        if not in_scope(resp.url):
            skipped.append({"path": url, "reason": f"redirected out of scope to {resp.url}"})
            continue
        if "html" not in resp.content_type.lower():
            skipped.append({"path": url, "reason": f"not HTML ({resp.content_type or 'no type'})"})
            continue
        page = extract_html(_decode(resp), base_url=resp.url)
        if not page.nofollow:
            for link in page.links:
                link = urldefrag(link)[0]
                if link not in seen and in_scope(link):
                    seen.add(link)
                    queue.append(link)
        if page.noindex:
            skipped.append({"path": url, "reason": "page asks not to be indexed (noindex)"})
            continue
        docs.append(make_doc(source=source.name, key=resp.url, url=resp.url, title=page.title,
                             text=page.text, license=source.license,
                             date=page.date or _header_date(resp.headers)))
    log(f"  {source.name}: {len(docs)} pages kept, {fetched} fetched, {len(skipped)} skipped")
    return docs, skipped
