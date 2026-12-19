"""Near-duplicate detection: MinHash signatures, LSH buckets, exact check.

A document is reduced to its set of word 5-grams ("shingles"). Two documents
are near-duplicates when the Jaccard similarity of those sets (shared shingles
divided by all shingles) is at least the threshold, 0.8 by default.

Comparing every pair is too slow for a large corpus, so each document gets a
128-number MinHash signature (one-permutation hashing with densification: one
hash per shingle, O(n)), cut into bands. Documents that agree on any whole
band become candidates. The band size follows the threshold so a pair at the
threshold is a candidate with at least 99% probability: 32 bands of 4 for
0.61 and above (at 0.8 a pair is missed about once in 20 million), 64 of 2
down to 0.27, and single values below that.
Every candidate is then checked with the exact Jaccard similarity, so the
estimate never decides on its own.

Plain Python, no third-party packages.
"""

from __future__ import annotations

import hashlib
from collections import defaultdict

NUM_BINS = 128
_EMPTY = (1 << 64) - 1


def hash64(text: str) -> int:
    return int.from_bytes(hashlib.blake2b(text.encode("utf-8"), digest_size=8).digest(), "big")


def shingles(text: str, size: int = 5) -> frozenset[int]:
    words = text.split()
    if len(words) <= size:
        return frozenset({hash64(" ".join(words))}) if words else frozenset()
    return frozenset(hash64(" ".join(words[i:i + size])) for i in range(len(words) - size + 1))


def signature(shingle_set: frozenset[int]) -> list[int]:
    sig = [_EMPTY] * NUM_BINS
    for h in shingle_set:
        b = h % NUM_BINS
        v = h // NUM_BINS
        if v < sig[b]:
            sig[b] = v
    # Densification: an empty bin borrows the value of the nearest filled bin
    # to its right (wrapping round), marked with the distance so a borrowed
    # value never equals a real one (real values are below 2**57).
    filled = [i for i, v in enumerate(sig) if v != _EMPTY]
    if not filled:
        return sig
    out = list(sig)
    for i in range(NUM_BINS):
        if sig[i] == _EMPTY:
            step = 1
            while sig[(i + step) % NUM_BINS] == _EMPTY:
                step += 1
            out[i] = (step << 57) | sig[(i + step) % NUM_BINS]
    return out


def jaccard(a: frozenset[int], b: frozenset[int]) -> float:
    if not a and not b:
        return 1.0
    inter = len(a & b)
    return inter / (len(a) + len(b) - inter)


def rows_for(threshold: float) -> int:
    if threshold >= 0.61:
        return 4
    if threshold >= 0.27:
        return 2
    return 1


class NearDuplicateIndex:
    """Holds the documents kept so far and finds one a new text nearly repeats."""

    def __init__(self, threshold: float = 0.8):
        self.threshold = threshold
        self.rows = rows_for(threshold)
        self.bands = NUM_BINS // self.rows
        self.buckets: dict[tuple, list[str]] = defaultdict(list)
        self.sets: dict[str, frozenset[int]] = {}

    def find(self, shingle_set: frozenset[int]) -> tuple[str, float] | None:
        """The kept document most similar to this one, if at or above the threshold."""
        if not shingle_set:
            return None
        sig = signature(shingle_set)
        candidates = set()
        for key in self._keys(sig):
            candidates.update(self.buckets.get(key, ()))
        best = None
        for doc_id in candidates:
            score = jaccard(shingle_set, self.sets[doc_id])
            if score >= self.threshold and (best is None or score > best[1]):
                best = (doc_id, score)
        return best

    def add(self, doc_id: str, shingle_set: frozenset[int]) -> None:
        if not shingle_set:
            return
        sig = signature(shingle_set)
        self.sets[doc_id] = shingle_set
        for key in self._keys(sig):
            self.buckets[key].append(doc_id)

    def _keys(self, sig: list[int]):
        r = self.rows
        return ((band, *sig[band * r:(band + 1) * r]) for band in range(self.bands))
