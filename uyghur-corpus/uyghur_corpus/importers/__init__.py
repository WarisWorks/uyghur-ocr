"""One importer per source type. Each returns (documents, skipped files)."""

from __future__ import annotations

from ..config import Source
from .files import import_files
from .po import import_po
from .web import crawl

IMPORTERS = {"files": import_files, "po": import_po, "website": crawl}


def import_source(source: Source, log) -> tuple[list[dict], list[dict]]:
    return IMPORTERS[source.type](source, log)
