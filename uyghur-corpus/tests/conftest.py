import random
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

# Real Uyghur words (UEY), used to make test documents of any length.
VOCAB = (
    "ئائىلە تەربىيە بالا ئانا ئاتا مەكتەپ ئۇيغۇر تىل كىتاب ئوقۇش يېزىش ئۆي شەھەر يېزا "
    "ئادەم دۇنيا ھايات ئىلىم مۇزىكا ناخشا ئۇسسۇل تارىخ مەدەنىيەت خەلق جەمئىيەت دەۋر "
    "ياخشى چوڭ كىچىك يېڭى كونا گۈزەل مۇھىم ئاساسىي تۇنجى بىرىنچى قەدىمكى يۇقىرى "
    "بىلەن ئۈچۈن ۋە ھەم بىر بۇ شۇ ئۇ بىز سىز ئۇلار ھەممە كۆپ ئاز "
    "بولىدۇ قىلىدۇ بېرىدۇ ئالىدۇ كېلىدۇ بارىدۇ ئۆگىنىدۇ ياشايدۇ ئوينايدۇ سۆزلەيدۇ "
    "ئالما سۇ نان چاي باغ تاغ دەريا ئاسمان قۇياش يۇلتۇز دوست قېرىنداش"
).split()


def uyghur_text(n_words: int, seed: int) -> str:
    rng = random.Random(seed)
    words = [rng.choice(VOCAB) for _ in range(n_words)]
    lines = [" ".join(words[i:i + 12]) for i in range(0, n_words, 12)]
    return "\n".join(lines)


@pytest.fixture
def make_text():
    return uyghur_text


@pytest.fixture
def write_sources(tmp_path):
    """Write a sources.yaml in tmp_path from a list of entries (or raw text)."""
    import yaml

    def _write(entries, text=None):
        path = tmp_path / "sources.yaml"
        path.write_text(text if text is not None else yaml.safe_dump({"sources": entries}, allow_unicode=True),
                        encoding="utf-8")
        return path

    return _write
