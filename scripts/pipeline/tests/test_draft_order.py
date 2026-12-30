import json

import pytest

from common import HERE
from draft_order import ExtraPick, Game, TradedPick, build_draft_order
from sync_games_and_order import league_teams

CASES = json.loads((HERE.parents[1] / "src/lib/engine/fixtures/draft-order.json").read_text())


@pytest.mark.parametrize("case", CASES, ids=lambda c: str(c["season"]))
def test_matches_the_shared_fixture(case):
    slots = build_draft_order(
        league_teams(),
        [Game(*g) for g in case["games"]],
        [TradedPick(**t) for t in case["trades"]],
        [ExtraPick(**e) for e in case["extras"]],
    )
    assert [s["overall_pick"] for s in slots] == list(range(1, len(slots) + 1))
    assert [list(s.values())[1:] for s in slots] == case["slots"]


def test_matches_the_real_2025_first_round():
    games = [Game(*g) for g in CASES[0]["games"]]
    order = [s["original_team"] for s in build_draft_order(league_teams(), games)[:32]]
    assert " ".join(order) == (
        "TEN CLE NYG NE JAX LV NYJ CAR NO CHI SF DAL MIA IND ATL ARI "
        "CIN SEA TB DEN PIT LAC GB MIN HOU LAR BAL DET WAS BUF KC PHI"
    )
