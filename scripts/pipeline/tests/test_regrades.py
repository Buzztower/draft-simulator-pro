import numpy as np
import polars as pl
import pytest

from gm_model import Expected, Model
from regrade_saved_mocks import DraftClass, regrade

REAL = [
    {"pick": 1, "team": "CAR", "pfr_player_name": "Marvin Star Jr.", "college": "Ohio St.",
     "position": "WR"},
    {"pick": 2, "team": "HOU", "pfr_player_name": "Josh Allen", "college": "Wyoming",
     "position": "QB"},
    {"pick": 9, "team": "JAX", "pfr_player_name": "Josh Allen", "college": "Kentucky",
     "position": "DE"},
    {"pick": 20, "team": "SEA", "pfr_player_name": "D'Andre Late", "college": "Miami (FL)",
     "position": "T"},
]  # fmt: skip


def mocked(overall, name, school="", position="WR", mine=True, prospect=None) -> dict:
    return {
        "overall": overall, "round": 1, "team": "DET", "prospectId": prospect, "name": name,
        "school": school, "position": position, **({"grade": {"letter": "B"}} if mine else {}),
    }  # fmt: skip


@pytest.fixture
def model() -> Model:
    index = {1: 300.0, 2: 0.0, 9: 100.0, 20: 150.0}
    scores = pl.DataFrame(
        {"season": [2027] * 4, "pick": list(index), "index": list(index.values())}
    )
    # Expects 100 from every pick and position, and misses by 80.
    flat = Expected(np.array([0, 1, 100, 0]), np.array([1.0]), np.array(["QB"]),
                    np.array([100.0]), 400.0, (80.0, 0.0))  # fmt: skip
    assert flat(50, "WR") == pytest.approx(100)
    return Model({1: scores, 2: scores}, {1: flat, 2: flat}, last_complete=2027, last_season=2028)


def mock(*picks) -> dict:
    return {"draft_year": 2027, "grade_score": "80.0", "picks_json": list(picks)}


def test_matches_names_through_suffixes_and_punctuation():
    drafted = DraftClass(REAL)
    assert drafted.find(mocked(5, "Marvin Star", "Ohio State"))["pick"] == 1
    assert drafted.find(mocked(5, "DAndre Late"))["pick"] == 20
    assert drafted.find(mocked(5, "Nobody Drafted")) is None


def test_two_players_with_one_name_need_the_school():
    drafted = DraftClass(REAL)
    assert drafted.find(mocked(5, "Josh Allen", "Kentucky"))["pick"] == 9
    assert drafted.find(mocked(5, "Josh Allen", "Wyoming"))["pick"] == 2
    assert drafted.find(mocked(5, "Josh Allen", "Iowa")) is None


def test_a_player_tied_to_our_board_on_draft_night_beats_the_name():
    entered = [
        {"prospect_id": 7, "overall_pick": 20, "player_name": "D'Andre Late"},
        # nflverse says someone else went here, so this entry proves nothing.
        {"prospect_id": 8, "overall_pick": 1, "player_name": "Wrong Entry"},
        {"prospect_id": None, "overall_pick": 9, "player_name": "Josh Allen"},
    ]
    drafted = DraftClass(REAL, entered)
    assert drafted.find(mocked(5, "Dre Late", prospect=7))["pick"] == 20
    assert drafted.find(mocked(5, "Nobody", prospect=8)) is None
    assert drafted.find(mocked(5, "Nobody")) is None


def test_regrade_scores_only_the_users_picks(model):
    result = regrade(
        mock(
            mocked(12, "Marvin Star"),
            mocked(30, "Josh Allen", "Wyoming", "QB"),
            mocked(1, "D'Andre Late", mine=False),
        ),
        1,
        DraftClass(REAL),
        model,
    )
    detail = result["breakdown_json"]
    assert result["regrade_season"] == 2027
    assert [(p["overall"], p["realPick"], p["actual"]) for p in detail["picks"]] == [
        (12, 1, 300), (30, 2, 0),
    ]  # fmt: skip
    assert (detail["steal"], detail["bust"]) == (12, 30)
    # +200 and -100, against a typical miss of 80 on each of two picks.
    assert result["score"] == round(75 + 10 * 100 / (80 * 2**0.5), 1)
    assert detail["delta"] == round(result["score"] - 80, 1)
    assert detail["inProgress"] is False


def test_an_undrafted_player_counts_as_zero_and_a_live_season_says_so(model):
    result = regrade(mock(mocked(12, "Nobody Drafted")), 2, DraftClass(REAL), model)
    detail = result["breakdown_json"]
    pick = detail["picks"][0]
    assert (pick["realPick"], pick["actual"], pick["expected"]) == (None, 0, 100)
    assert (detail["steal"], detail["bust"]) == (None, 12)
    assert result["regrade_season"] == 2028 and detail["inProgress"] is True


def test_a_mock_without_picks_is_left_alone(model):
    empty = mock(mocked(1, "Marvin Star", mine=False))
    assert regrade(empty, 1, DraftClass(REAL), model) is None
    ungraded = {**mock(mocked(12, "Marvin Star")), "grade_score": None}
    assert regrade(ungraded, 1, DraftClass(REAL), model)["breakdown_json"]["delta"] is None
