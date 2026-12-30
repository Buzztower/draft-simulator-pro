"""Copies the real draft from nflverse, for /admin/draft-night to check our own entries against.

It never touches the picks an admin entered: the console shows the differences, and an admin
decides which to take.
"""

from datetime import UTC, datetime

import nflreadpy as nfl
import polars as pl

from common import DRAFT_YEAR, connect, parse_args, position_group, team_code


def draft_rows(picks: pl.DataFrame, season: int) -> list[dict]:
    return [
        {
            "season": season,
            "overall_pick": row["pick"],
            "round": row["round"],
            "team_code": team_code(row["team"]),
            "player_name": row["pfr_player_name"],
            "position": position_group(row["position"]),
            "school": row["college"],
            "gsis_id": row["gsis_id"],
            "pfr_player_id": row["pfr_player_id"],
        }
        for row in picks.filter(pl.col("season") == season).sort("pick").to_dicts()
    ]


def main() -> None:
    season = ("--season", {"type": int, "default": DRAFT_YEAR})
    args = parse_args("Copy real draft picks from nflverse", season)
    db = connect(args.dry_run)
    rows = draft_rows(nfl.load_draft_picks(), args.season)
    print(f"{args.season} draft: {len(rows)} picks in nflverse.")
    if db is None or args.dry_run:
        print("Dry run: nothing written to Supabase.")
        return
    # Sent every time, because the column's default only applies to new rows.
    now = datetime.now(UTC).isoformat()
    rows = [{**row, "synced_at": now} for row in rows]
    db.upsert("nflverse_draft_picks", rows, on_conflict="season,overall_pick")
    print(f"Saved {len(rows)} picks.")


if __name__ == "__main__":
    main()
