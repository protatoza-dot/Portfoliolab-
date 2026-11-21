"""The shared core must reproduce the original Streamlit app's numbers exactly (offline, synthetic prices)."""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent


def test_core_matches_original_app(tmp_path):
    out = tmp_path / "core.json"
    subprocess.run(
        [sys.executable, "-I", str(ROOT / "tools" / "make_parity_fixture.py"), "core", str(HERE.parent), str(out)],
        check=True, capture_output=True,
    )
    expected = json.loads((HERE / "fixtures" / "parity_app.json").read_text(encoding="utf-8"))
    assert json.loads(out.read_text(encoding="utf-8")) == expected


def test_apportion_sums_exactly():
    sys.path.insert(0, str(HERE.parent))
    import portfolio_core as core

    for total in (100.0, 28571.43, 1_000_000.0, 1_234_567_890.55):
        parts = core.apportion([0.421337, 0.257163, 0.0, 0.11, 0.2115], total)
        assert round(parts.sum(), 2) == round(total, 2)
