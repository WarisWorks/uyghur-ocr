"""The crawler's rules: allowed: true, robots.txt, 2-second gap, same site. No network is used."""

from uyghur_corpus.config import Source
from uyghur_corpus.importers.web import Response, Throttle, crawl

ROBOTS = "User-agent: *\nDisallow: /ug/private/\n"
PAGES = {
    "https://site.example/ug/": '<title>باش بەت</title><p>ئۇيغۇر تىلى</p>'
                                '<a href="/ug/a">a</a><a href="/ug/private/x">p</a>'
                                '<a href="https://other.example/ug/">other</a><a href="/en/">en</a>',
    "https://site.example/ug/a": '<p>ماقالە</p><a href="/ug/b#top">b</a><a href="/ug/">home</a>',
    "https://site.example/ug/b": '<meta name="robots" content="noindex"><p>يوشۇرۇن</p><a href="/ug/c">c</a>',
    "https://site.example/ug/c": '<p>ئۈچىنچى</p>',
}


class FakeSite:
    def __init__(self, robots=ROBOTS, robots_status=200):
        self.robots, self.robots_status = robots, robots_status
        self.requests = []
        self.t = 0.0
        self.sleeps = []

    def clock(self):
        return self.t

    def sleep(self, s):
        self.sleeps.append(s)
        self.t += s

    def fetch(self, url):
        self.requests.append((self.t, url))
        self.t += 0.1  # each request takes a little time
        if url.endswith("/robots.txt"):
            return Response(self.robots_status, url, "text/plain", self.robots.encode(), {})
        if url in PAGES:
            return Response(200, url, "text/html; charset=utf-8", PAGES[url].encode(), {})
        return Response(404, url, "", b"", {})


def source(**kw):
    base = dict(name="site", type="website", license="CC BY 4.0", url="https://site.example/ug/",
                allowed=True, include="/ug/", max_pages=50, delay=2.0)
    base.update(kw)
    return Source(**base)


def run(site, **kw):
    return crawl(source(**kw), log=lambda *_: None, fetch=site.fetch, clock=site.clock, sleep=site.sleep)


def test_nothing_is_fetched_unless_allowed():
    site = FakeSite()
    docs, skipped = run(site, allowed=False)
    assert docs == [] and site.requests == []
    assert skipped[0]["reason"] == "website not marked allowed: true"


def test_crawl_respects_robots_scope_and_noindex():
    site = FakeSite()
    docs, skipped = run(site)
    urls = [u for _, u in site.requests]
    assert urls[0] == "https://site.example/robots.txt"
    assert "https://site.example/ug/private/x" not in urls       # robots.txt Disallow
    assert not any("other.example" in u or "/en/" in u for u in urls)  # same site, under include
    assert [d["url"] for d in docs] == ["https://site.example/ug/", "https://site.example/ug/a",
                                         "https://site.example/ug/c"]
    assert "يوشۇرۇن" not in " ".join(d["text"] for d in docs)    # noindex page not kept
    assert urls.count("https://site.example/ug/") == 1           # each page once
    reasons = {s["path"]: s["reason"] for s in skipped}
    assert reasons["https://site.example/ug/private/x"] == "disallowed by robots.txt"


def test_at_least_two_seconds_between_requests():
    site = FakeSite()
    run(site, delay=2.0)
    times = [t for t, _ in site.requests]
    assert len(times) >= 4
    assert all(b - a >= 2.0 - 1e-9 for a, b in zip(times, times[1:]))


def test_delay_cannot_go_below_two_seconds():
    assert Throttle(0.1).delay == 2.0
    assert Throttle(5).delay == 5


def test_crawl_delay_in_robots_txt_is_obeyed_when_longer():
    site = FakeSite(robots="User-agent: *\nCrawl-delay: 7\n")
    run(site)
    times = [t for t, _ in site.requests]
    assert all(b - a >= 7 - 1e-9 for a, b in zip(times, times[1:]))


def test_robots_txt_server_error_means_no_crawl():
    site = FakeSite(robots_status=503)
    docs, skipped = run(site)
    assert docs == [] and len(site.requests) == 1
    assert "robots.txt unavailable" in skipped[-1]["reason"]


def test_robots_txt_forbidden_means_nothing_allowed():
    site = FakeSite(robots_status=403)
    docs, _ = run(site)
    assert docs == [] and len(site.requests) == 1


def test_missing_robots_txt_allows_crawling():
    site = FakeSite(robots_status=404)
    docs, _ = run(site)
    assert len(docs) == 3


def test_max_pages():
    site = FakeSite()
    docs, _ = run(site, max_pages=1)
    assert len(docs) == 1 and len(site.requests) == 2  # robots.txt + one page
