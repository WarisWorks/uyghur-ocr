"""Read and check sources.yaml. Only sources listed there are ever imported."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

import yaml

SOURCE_TYPES = ("files", "po", "website")
NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")
#: Never wait less than this between two requests to a website.
MIN_DELAY_SECONDS = 2.0


class ConfigError(Exception):
    pass


@dataclass
class Source:
    name: str
    type: str
    license: str
    path: Path | None = None
    url: str | None = None
    allowed: bool = False
    extensions: list[str] | None = None
    include: str | None = None
    max_pages: int = 200
    delay: float = MIN_DELAY_SECONDS
    notes: str | None = None
    extra: dict = field(default_factory=dict)


@dataclass
class Config:
    path: Path
    sources: list[Source]

    @property
    def names(self) -> list[str]:
        return [s.name for s in self.sources]

    def get(self, name: str) -> Source | None:
        return next((s for s in self.sources if s.name == name), None)


def load_config(path: Path) -> Config:
    path = Path(path)
    if not path.is_file():
        raise ConfigError(
            f"{path} not found. Copy sources.example.yaml to sources.yaml and list your sources in it."
        )
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    entries = data.get("sources") or []
    if not isinstance(entries, list):
        raise ConfigError(f"{path}: 'sources' must be a list")

    base = path.resolve().parent
    errors: list[str] = []
    sources: list[Source] = []
    seen: set[str] = set()
    for i, entry in enumerate(entries, 1):
        where = f"{path.name}, source {i}"
        if not isinstance(entry, dict):
            errors.append(f"{where}: must be a mapping with name, type, license ...")
            continue
        name = str(entry.get("name", "")).strip()
        if not NAME_RE.match(name):
            errors.append(f"{where}: name {name!r} must be lowercase letters, digits, - or _")
        elif name in seen:
            errors.append(f"{where}: name {name!r} is used twice")
        seen.add(name)
        where = f"{path.name}, source {name or i}"

        kind = entry.get("type")
        if kind not in SOURCE_TYPES:
            errors.append(f"{where}: type must be one of {', '.join(SOURCE_TYPES)}")
        license_ = str(entry.get("license") or "").strip()
        if not license_:
            errors.append(f"{where}: license is required (write 'unknown' only if you have checked)")

        src = Source(name=name, type=kind, license=license_, notes=entry.get("notes"))
        if kind in ("files", "po"):
            raw = entry.get("path")
            if not raw:
                errors.append(f"{where}: path is required for type {kind}")
            else:
                p = Path(str(raw)).expanduser()
                src.path = p if p.is_absolute() else (base / p)
            exts = entry.get("extensions")
            if exts is not None:
                src.extensions = [e if e.startswith(".") else f".{e}" for e in (str(x).lower() for x in exts)]
        elif kind == "website":
            url = str(entry.get("url") or "")
            if not re.match(r"^https?://[^/\s]+", url):
                errors.append(f"{where}: url must start with http:// or https://")
            src.url = url
            allowed = entry.get("allowed", False)
            if not isinstance(allowed, bool):
                errors.append(f"{where}: allowed must be true or false")
            src.allowed = allowed is True
            src.include = entry.get("include")
            try:
                src.max_pages = int(entry.get("max_pages", 200))
                src.delay = max(MIN_DELAY_SECONDS, float(entry.get("delay", MIN_DELAY_SECONDS)))
            except (TypeError, ValueError):
                errors.append(f"{where}: max_pages and delay must be numbers")
        sources.append(src)

    if errors:
        raise ConfigError("\n".join(errors))
    return Config(path=path, sources=sources)
