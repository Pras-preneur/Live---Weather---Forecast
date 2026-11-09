import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import modeling  # noqa: E402


@pytest.fixture(scope="session")
def bundle(tmp_path_factory):
    d = tmp_path_factory.mktemp("models")
    meta = modeling.train(n=6000, seed=3, out_dir=d)
    models, meta2 = modeling.load(d)
    return models, meta2, d, meta
