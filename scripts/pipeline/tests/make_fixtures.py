"""Rebuilds the fixture both engines are tested against. Needs network access.

    uv run python -m tests.make_fixtures

Seasons: 2024 is complete, 2025 is cut after the wild card round to cover byes and live
playoff clubs, and 2026 is cut after week 12 to cover an unfinished season.
"""

import json
from dataclasses import asdict

import nflreadpy as nfl

from common import HERE
from draft_order import ExtraPick, TradedPick, build_draft_order
from sync_games_and_order import league_games, league_teams, normalise_games

OUT = HERE.parents[1] / "src/lib/engine/fixtures/draft-order.json"
TRADES = [TradedPick(1, "GB", "DAL"), TradedPick(4, "MIN", "CAR")]
EXTRAS = [ExtraPick(3, 2, "SF"), ExtraPick(3, 1, "MIN", "NE"), ExtraPick(7, 1, "LAR")]


def cut(rows: list[dict], season: int) -> list[dict]:
    if season == 2026:
        return [
            r if r["week"] <= 12 else {**r, "home_score": None, "away_score": None} for r in rows
        ]
    if season == 2025:
        return [r for r in rows if r["game_type"] in ("REG", "WC")]
    return rows


def main() -> None:
    cases = []
    for season in (2024, 2025, 2026):
        rows = cut(normalise_games(nfl.load_schedules([season])), season)
        trades, extras = (TRADES, EXTRAS) if season == 2024 else ([], [])
        slots = build_draft_order(league_teams(), league_games(rows), trades, extras)
        cases.append(
            {
                "season": season,
                "games": [
                    [r[k] for k in ("game_type", "home_team", "away_team", "home_score",
                                    "away_score")]
                    for r in rows
                ],
                "trades": [asdict(t) for t in trades],
                "extras": [asdict(e) for e in extras],
                "slots": [
                    [s[k] for k in ("round", "original_team", "current_team", "is_compensatory",
                                    "is_projected", "source_note")]
                    for s in slots
                ],
            }
        )  # fmt: skip
    OUT.write_text(json.dumps(cases, separators=(",", ":")) + "\n")
    print(f"Wrote {OUT.name}: {OUT.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
