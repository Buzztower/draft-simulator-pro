"""First-time setup: 32 teams, starting needs, known pick trades and a placeholder board.

Safe to run again. It never overwrites anything an admin may have edited: needs are only
filled where a team has none, trades and prospects only when that draft year has no rows.
"""

from collections import Counter

import nflreadpy as nfl
import polars as pl

from common import DRAFT_YEAR, TEAMS, connect, parse_args, position_group, team_code
from team_needs import estimate_needs

BOARD_SIZE = 250
BOARD_SAMPLE = range(2018, 2027)


def placeholder_board(picks: pl.DataFrame) -> list[dict]:
    """A board shaped like recent drafts, with names nobody could mistake for a player.

    Each rank takes the position that is furthest behind its real share of picks so far.
    """
    sample = picks.filter(pl.col("season").is_in(list(BOARD_SAMPLE))).with_columns(
        group=pl.col("position").map_elements(position_group, return_dtype=pl.String)
    )
    by_pick: dict[int, Counter] = {}
    for row in sample.select("pick", "group").to_dicts():
        by_pick.setdefault(row["pick"], Counter())[row["group"]] += 1
    owed: Counter = Counter()
    used: Counter = Counter()
    board = []
    for rank in range(1, BOARD_SIZE + 1):
        here = by_pick[rank]
        for group, count in here.items():
            owed[group] += count / here.total()
        position = max(sorted(owed), key=lambda g: owed[g] - used[g])
        used[position] += 1
        board.append(
            {
                "draft_year": DRAFT_YEAR,
                "full_name": f"Placeholder {position} {used[position]}",
                "position": position,
                "school": "TBD",
                "big_board_rank": rank,
                "positional_rank": used[position],
                "is_placeholder": True,
            }
        )
    return board


def known_trades(trades: pl.DataFrame) -> tuple[list[dict], list[str]]:
    """Traded picks nflverse is clear about, and a list of the ones a person must sort out.

    nflverse names who gave the pick, not whose pick it was. That is only certain when the
    giver never received another pick in the round, gave one, and set no condition.
    """
    rows = trades.filter((pl.col("pick_season") == DRAFT_YEAR) & pl.col("pick_round").is_not_null())
    moves = [
        {**r, "gave": team_code(r["gave"]), "received": team_code(r["received"])}
        for r in rows.sort("trade_date", "trade_id").to_dicts()
    ]
    gave = Counter((m["pick_round"], m["gave"]) for m in moves)
    received = {(m["pick_round"], m["received"]) for m in moves}
    clear, unclear = [], []
    for m in moves:
        key = (m["pick_round"], m["gave"])
        if gave[key] > 1 or key in received or m["conditional"]:
            unclear.append(
                f"Round {m['pick_round']}: {m['gave']} to {m['received']}, {m['trade_date']}"
            )
            continue
        clear.append(
            {
                "season": DRAFT_YEAR,
                "round": m["pick_round"],
                "original_team": m["gave"],
                "to_team": m["received"],
                "announced_date": m["trade_date"].isoformat(),
                "conditions_note": "Imported from nflverse. Check before relying on it.",
            }
        )
    return clear, unclear


def main() -> None:
    args = parse_args("Seed teams, needs, known trades and a placeholder board")
    db = connect(args.dry_run)
    season = DRAFT_YEAR - 1
    picks = nfl.load_draft_picks()
    needs = estimate_needs(nfl.load_snap_counts([season]), picks, nfl.load_players(), season)
    board = placeholder_board(picks)
    trades, unclear = known_trades(nfl.load_trades())

    print("Starting needs (5 is urgent):")
    for code, team in needs.items():
        urgent = [p for p, level in team.items() if level == 5]
        print(f"  {code:<4}{', '.join(urgent) or 'none'}")
    print(f"Board: {len(board)} placeholders, {dict(Counter(p['position'] for p in board))}")
    print(f"Trades: {len(trades)} clear. Enter these by hand in /admin:")
    for line in unclear:
        print(f"  {line}")

    if db is None or args.dry_run:
        print("Dry run: nothing written to Supabase.")
        return

    identity = [
        {
            **{k: t[k] for k in ("code", "city", "name", "conference", "division")},
            "accent_hex": t["accent"],
        }
        for t in TEAMS
    ]
    db.upsert("teams", identity, on_conflict="code")
    unset = [t["code"] for t in db.select("teams", order="code") if not t["needs_json"]]
    for code in unset:
        db.update("teams", {"needs_json": needs[code]}, code=f"eq.{code}")
    print(f"Teams: 32 saved, needs filled for {len(unset)}. Cap space stays unset until entered.")

    for table, rows, year_column in (
        ("traded_picks_manual", trades, "season"),
        ("prospects", board, "draft_year"),
    ):
        if db.select(table, order="id", **{year_column: f"eq.{DRAFT_YEAR}"}):
            print(f"{table}: already has {DRAFT_YEAR} rows, left alone.")
            continue
        db.upsert(table, rows, on_conflict="id")
        print(f"{table}: added {len(rows)} rows.")


if __name__ == "__main__":
    main()
