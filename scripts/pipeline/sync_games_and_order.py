"""Loads the season's games from nflverse and rebuilds the projected draft order."""

from datetime import date

import nflreadpy as nfl
import polars as pl

from common import DRAFT_YEAR, TEAMS, Supabase, connect, parse_args, team_code
from draft_order import ExtraPick, Game, Team, TradedPick, build_draft_order


def normalise_games(schedule: pl.DataFrame) -> list[dict]:
    """Rows for seasons_games, with our team codes."""
    return [
        {
            **{k: row[k] for k in ("game_id", "season", "week", "game_type")},
            "home_team": team_code(row["home_team"]),
            "away_team": team_code(row["away_team"]),
            "home_score": row["home_score"],
            "away_score": row["away_score"],
        }
        for row in schedule.sort("game_id").to_dicts()
    ]


def league_teams() -> list[Team]:
    return [Team(t["code"], t["conference"], t["division"]) for t in TEAMS]


def league_games(rows: list[dict]) -> list[Game]:
    return [
        Game(r["game_type"], r["home_team"], r["away_team"], r["home_score"], r["away_score"])
        for r in rows
    ]


def stored_picks(db: Supabase, draft_year: int) -> tuple[list[TradedPick], list[ExtraPick]]:
    """Trades and extra picks entered in /admin."""
    season = f"eq.{draft_year}"
    trades = db.select("traded_picks_manual", order="id", season=season)
    extras = db.select("compensatory_picks", order="id", season=season)
    return (
        [TradedPick(t["round"], t["original_team"], t["to_team"]) for t in trades],
        [
            ExtraPick(e["round"], e["position_in_round"], e["original_team"], e["to_team"])
            for e in extras
        ],
    )


def main() -> None:
    args = parse_args(
        "Sync games and the projected draft order",
        ("--season", {"type": int, "default": DRAFT_YEAR - 1, "help": "NFL season to load"}),
    )
    draft_year = args.season + 1
    db = connect(args.dry_run)
    games = normalise_games(nfl.load_schedules([args.season]))
    played = sum(g["home_score"] is not None for g in games)
    print(f"{args.season} season: {played} of {len(games)} games played, as of {date.today()}.")

    trades, extras = stored_picks(db, draft_year) if db else ([], [])
    slots = build_draft_order(league_teams(), league_games(games), trades, extras)
    print(f"{draft_year} order: {len(slots)} picks, {len(trades)} traded, {len(extras)} extra.")
    for slot in slots[:32]:
        print(f"{slot['overall_pick']:>3}  {slot['current_team']:<4}{slot['source_note'] or ''}")

    if db is None or args.dry_run:
        print("Dry run: nothing written to Supabase.")
        return
    db.upsert("seasons_games", games, on_conflict="game_id")
    db.rpc("replace_draft_order", p_season=draft_year, p_slots=slots)
    print(f"Saved {len(games)} games and {len(slots)} picks.")


if __name__ == "__main__":
    main()
