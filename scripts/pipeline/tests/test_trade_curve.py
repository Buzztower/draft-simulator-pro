import json

import numpy as np
import polars as pl
import pytest

from compute_trade_curve import ENGINE_FILE, PICKS, blend, fit, normalise, outcomes_by_pick


def test_engine_file_gives_a_falling_curve_from_1000_to_5():
    p = json.loads(ENGINE_FILE.read_text())
    curve = normalise(blend(PICKS, p["a"], p["b"], p["c"], p["d"])).round(2)
    assert curve[0] == 1000 and curve[-1] == 5
    assert (np.diff(curve) < 0).all()


def test_fit_recovers_a_known_curve_from_noise():
    truth = blend(PICKS, 20, 0.4, 25, 0.01)
    noisy = truth + np.random.default_rng(1).normal(0, 1, len(PICKS))
    fitted = blend(PICKS, *fit(PICKS, noisy, np.full(len(PICKS), 17)))
    assert np.abs(fitted - truth).max() < 2


def test_outcome_score_weights():
    picks = pl.DataFrame(
        {
            "season": [2007, 2015], "pick": [1, 1], "pfr_player_id": ["Old", "New"],
            "w_av": [100, None], "probowls": [2, None], "allpro": [1, None],
        }
    )  # fmt: skip
    # New played every snap in one of their first 3 seasons, and in a 4th that is too late.
    snaps = pl.DataFrame(
        {
            "game_id": ["g1", "g2"], "season": [2015, 2018], "team": ["X", "X"],
            "pfr_player_id": ["New", "New"], "offense_pct": [1.0, 1.0], "defense_pct": [0.0, 0.0],
        }
    )  # fmt: skip
    row = outcomes_by_pick(picks, snaps).to_dicts()[0]
    # The 2007 player has no snap data, so that class does not dilute the snap average.
    assert row["snap_share"] == pytest.approx(1 / 3)
    assert row["outcome"] == pytest.approx(0.6 * 50 + 0.25 * 30 / 3 + 0.15 * 8)
