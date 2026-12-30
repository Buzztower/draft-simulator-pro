import httpx
import polars as pl
import pytest

from common import Supabase, name_key, school_key, team_code
from sync_cfbd_prospects import fetch_stats, group_stats
from sync_combine import combine_updates, unmatched
from sync_draft_results import draft_rows
from team_needs import age_factor, season_quality


@pytest.mark.parametrize(
    ("a", "b"), [("Marvin Harrison Jr.", "marvin harrison"), ("Ja'Marr Chase", "JaMarr Chase"),
                 ("Amon-Ra St. Brown", "Amon Ra St Brown"), ("José Ramírez III", "Jose Ramirez")]
)  # fmt: skip
def test_names_match(a, b):
    assert name_key(a) == name_key(b)


def test_schools_match_without_merging_different_ones():
    assert school_key("Ohio St.") == school_key("Ohio State")
    assert school_key("Miami (FL)") == school_key("Miami")
    assert school_key("Miami (OH)") != school_key("Miami")
    assert school_key("Boston Col.") == school_key("Boston College")


def test_team_codes():
    assert [team_code(c) for c in ("LA", "SDG", "OAK", "GNB", "BUF")] == [
        "LAR", "LAC", "LV", "GB", "BUF",
    ]  # fmt: skip
    with pytest.raises(ValueError):
        team_code("XXX")


def combine_row(name, year=2027, **over):
    return {
        "season": year, "player_name": name, "school": "Ohio St.", "pos": "WR", "ht": "6-2",
        "wt": 210.0, "forty": 4.4, "vertical": 38.0, "broad_jump": 125.0, "cone": None,
        "shuttle": None, "bench": None, **over,
    }  # fmt: skip


def test_combine_scores_against_position_peers_and_skips_strangers():
    peers = [combine_row(f"Peer {i}", 2020, forty=4.5, vertical=30.0, broad_jump=110.0)
             for i in range(30)]  # fmt: skip
    combine = pl.DataFrame([*peers, combine_row("Test Player Jr.", wt=None)],
                           infer_schema_length=None)  # fmt: skip
    board = [
        {"id": 1, "full_name": "Test Player", "school": "Ohio State"},
        {"id": 2, "full_name": "Test Player", "school": "Oregon"},
    ]
    [update] = combine_updates(combine, board, 2027)
    assert update["id"] == 1
    assert update["values"]["height_in"] == 74
    assert update["values"]["combine_json"]["athleticism_score"] > 9
    assert "weight_lb" not in update["values"]


def test_combine_players_missing_from_the_board_are_listed():
    combine = pl.DataFrame([combine_row("Test Player Jr."), combine_row("Test Stranger"),
                            combine_row("Last Year", 2026)])  # fmt: skip
    board = [{"id": 1, "full_name": "Test Player", "school": "Ohio State"}]
    assert unmatched(combine, board, 2027) == ["Test Stranger (WR, Ohio St.)"]


def test_draft_results_use_our_codes():
    row = {
        "season": 2027, "round": 1, "pick": 2, "team": "RAM", "pfr_player_name": "Test Rusher",
        "position": "OLB", "college": "Ohio St.", "gsis_id": None, "pfr_player_id": "TestRu00",
    }  # fmt: skip
    picks = pl.DataFrame([row, {**row, "pick": 1, "team": "LVR"}, {**row, "season": 2026}])
    first, second = draft_rows(picks, 2027)
    assert (first["overall_pick"], first["team_code"]) == (1, "LV")
    assert (second["team_code"], second["position"]) == ("LAR", "EDGE")


def stat(player_id, stat_type, value, player="A. Smith", category="passing"):
    return {
        "playerId": player_id, "player": player, "team": "Oregon", "category": category,
        "statType": stat_type, "stat": value,
    }  # fmt: skip


def test_college_stats_are_grouped_and_namesakes_dropped():
    rows = [
        stat(1, "YDS", "3000"),
        stat(1, "PCT", "0.652"),
        stat(2, "YDS", "10", player="B. Jones"),
        stat(3, "YDS", "20", player="B. Jones"),
    ]
    assert group_stats(rows) == {("asmith", "oregon"): {"passing": {"YDS": 3000, "PCT": 0.652}}}


def test_college_stats_retry_when_busy_and_fail_loudly():
    answers = iter([429, 503, 200])
    http = httpx.Client(
        base_url="https://x.test",
        transport=httpx.MockTransport(lambda _: httpx.Response(next(answers), json=[])),
    )
    assert fetch_stats(http, 2026, "passing", pause=0) == []
    denied = httpx.Client(
        base_url="https://x.test", transport=httpx.MockTransport(lambda _: httpx.Response(401))
    )
    with pytest.raises(httpx.HTTPStatusError):
        fetch_stats(denied, 2026, "passing", pause=0)


def test_supabase_reads_every_page():
    def handler(request):
        start = int(request.url.params["offset"])
        return httpx.Response(200, json=[{"id": i} for i in range(start, min(start + 1000, 1500))])

    db = Supabase("https://x.test", "key", transport=httpx.MockTransport(handler))
    assert len(db.select("prospects", order="id")) == 1500


def test_need_inputs_move_the_right_way():
    assert season_quality(1) > season_quality(32) > season_quality(250) >= 1
    assert age_factor(33, "WR") < age_factor(33, "QB") < age_factor(25, "QB") == 1
