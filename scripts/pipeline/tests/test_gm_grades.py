import re
from dataclasses import replace

import numpy as np
import polars as pl
import pytest

from common import HERE, Supabase
from compute_gm_grades import drafted_by, rollup
from gm_model import (
    CAREER,
    CUTOFFS,
    GROUPS,
    Model,
    fit_expected,
    full_seasons,
    grade,
    index_in_class,
    is_provisional,
    window_scores,
)
from gm_tenures import Tenure, problems, read_tenures

LAST = 2025
POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "DB"]


@pytest.fixture(scope="module")
def history() -> tuple[pl.DataFrame, pl.DataFrame]:
    """Sixteen made-up classes whose players get worse with every pick, and linemen better."""
    rng = np.random.default_rng(7)
    rows = [
        {
            "season": season,
            "pick": pick,
            "group": (group := POSITIONS[int(rng.integers(len(POSITIONS)))]),
            "raw": float(rng.exponential(10 + 40 * np.exp(-pick / 40)))
            * (1.5 if group == "OL" else 1),
        }
        for season in range(2007, 2023)
        for pick in range(1, 257)
    ]
    picks = pl.DataFrame(rows)
    return picks, picks.select("season", "pick", index_in_class(picks, "raw"))


@pytest.fixture(scope="module")
def expected(history):
    return fit_expected(*history, (2007, 2022))


def test_a_class_averages_100(history):
    means = history[1].group_by("season").agg(pl.col("index").mean())["index"]
    assert means.to_list() == pytest.approx([100] * 16)


def test_a_class_nobody_has_played_from_is_all_100():
    rows = pl.DataFrame({"season": [2026, 2026], "pick": [1, 2], "raw": [0.0, 0.0]})
    assert rows.select(index_in_class(rows, "raw"))["index"].to_list() == [100, 100]


def test_expectations_stay_in_bounds_for_any_pick_and_position(expected):
    values = [expected(pick, group) for pick in range(1, 301) for group in {*GROUPS.values()}]
    assert np.isfinite(values).all()
    assert min(values) >= 0
    assert max(values) <= expected.top


def test_expectations_fall_with_the_pick(expected):
    assert (np.diff(expected.base(np.arange(1, 263))) <= 0).all()
    assert expected(1, "WR") > expected(100, "WR") > expected(250, "WR")


def test_a_position_that_returns_more_is_expected_to(expected):
    assert expected(50, "OL") > 1.15 * expected(50, "WR")
    # A position nobody has drafted is treated like any other.
    assert expected(50, "ST") == pytest.approx(float(expected.base(50)))


def test_misses_are_positive_and_grow_with_expectations(expected):
    miss = expected.miss(np.array([0.0, 50.0, 200.0, 400.0]))
    assert (miss > 0).all() and (np.diff(miss) >= 0).all()


def test_classes_are_provisional_until_three_full_seasons():
    assert [full_seasons(s, LAST) for s in (2022, 2023, 2024, 2025, 2026)] == [4, 3, 2, 1, 0]
    assert [is_provisional(s, LAST) for s in (2022, 2023, 2024, 2025, 2026)] == [
        False, False, True, True, True,
    ]  # fmt: skip


def test_provisional_classes_are_judged_on_the_seasons_they_have_started():
    model = Model({}, {}, last_complete=2025, last_season=2026)
    assert [model.window_for(s) for s in (2023, 2024, 2025, 2026)] == [CAREER, 3, 2, 1]


def test_window_scores_count_only_the_window_and_skip_unstarted_ones():
    lines = pl.DataFrame(
        [
            {"season": 2024, "pick": pick, "group": "WR", "year": year,
             "snap": snap, "avail": 1.0 if snap else 0.0, "production": snap * 100 or None}
            for pick, snaps in ((1, (0.2, 0.9)), (2, (0.8, 0.0)), (3, (0.0, 0.0)))
            for year, snap in zip((2024, 2025), snaps, strict=True)
        ]
    )  # fmt: skip
    first = dict(window_scores(lines, 1, (2024, 2024)).select("pick", "index").rows())
    second = dict(window_scores(lines, 2, (2024, 2024)).select("pick", "index").rows())
    assert first[2] > first[1] > first[3] == 0
    assert second[1] > second[2]
    assert window_scores(lines, 3, (2024, 2024)).is_empty()


def test_grading_nothing_and_grading_par():
    rows = pl.DataFrame(
        {
            "index": [100.0, 0.0],
            "expected": [50.0, 50.0],
            "added": [50.0, -50.0],
            "miss": [60.0] * 2,
        }
    )
    assert grade(rows.clear()) is None and rollup(rows.clear()) is None
    par = grade(rows)
    assert (par.score, par.letter, par.hits) == (75, "B-", 1)


def test_the_same_average_means_more_over_more_picks():
    pick = pl.DataFrame({"index": [80.0], "expected": [60.0], "added": [20.0], "miss": [60.0]})
    few, many = grade(pl.concat([pick] * 4)), grade(pl.concat([pick] * 64))
    assert few.per_pick == many.per_pick == 20
    assert 75 < few.score < many.score <= 100


def test_letters_match_the_site():
    source = (HERE.parents[1] / "src/lib/engine/gradeMock.ts").read_text()
    block = source.split("export const CUTOFFS", 1)[1].split("];", 1)[0]
    assert CUTOFFS == [(int(n), g) for n, g in re.findall(r"\[(\d+), '([^']+)'\]", block)]


def test_the_tenure_file_is_complete():
    assert problems(read_tenures(), 2026) == []


def test_the_tenure_check_catches_mistakes():
    good = read_tenures()
    i, one = next((i, t) for i, t in enumerate(good) if t.team == "GB" and t.active)

    def broken(**changes) -> str:
        return " ".join(problems([*good[:i], replace(one, **changes), *good[i + 1 :]], 2026))

    assert "needs a note" in broken(notes="TODO")
    assert "Wikipedia source" in broken(source_url="https://example.com")
    assert "open ended, but not active" in broken(active=False)
    assert "nobody listed" in broken(first=one.first + 1)
    assert "overlap" in broken(first=one.first - 1)
    assert "unknown control" in broken(control="boss")


def test_a_gm_is_credited_only_with_their_drafts():
    rows = pl.DataFrame({"season": [2010, 2011, 2011, 2013], "team": ["GB", "GB", "KC", "KC"]})
    one = replace(read_tenures()[0], team="GB", first=2011, last=2011)
    two = replace(one, team="KC", first=2012, last=None)
    assert drafted_by(rows, [one, two]).rows() == [(2011, "GB"), (2013, "KC")]


def test_slugs():
    base = read_tenures()[0]
    names = {
        "A.J. Smith": "aj-smith",
        "Mike O'Neil": "mike-oneil",
        "José Díaz-Ruiz": "jose-diaz-ruiz",
    }
    assert {name: replace(base, name=name).slug for name in names} == names
    assert isinstance(base, Tenure)


def test_delete_needs_a_filter():
    with pytest.raises(ValueError, match="every row"):
        Supabase("http://localhost", "key").delete("gm_report_cards")
