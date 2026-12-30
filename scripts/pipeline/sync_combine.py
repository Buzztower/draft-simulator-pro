"""Adds combine measurements and an athleticism score to our prospects."""

import nflreadpy as nfl
import polars as pl

from common import DRAFT_YEAR, connect, name_key, parse_args, position_group, school_key

# Metric, and whether a bigger number is better.
METRICS = {
    "forty": False, "vertical": True, "broad_jump": True, "cone": False, "shuttle": False,
    "bench": True,
}  # fmt: skip
MIN_METRICS = 3
MIN_PEERS = 20


def athleticism_score(row: dict, history: pl.DataFrame) -> float | None:
    """0 to 10: the average percentile against everyone tested at the position since 2000."""
    peers = history.filter(pl.col("group") == position_group(row["pos"]))
    percentiles = []
    for metric, higher in METRICS.items():
        value = row[metric]
        values = peers[metric].drop_nulls()
        if value is None or len(values) < MIN_PEERS:
            continue
        beaten = (values < value).sum() if higher else (values > value).sum()
        percentiles.append((beaten + (values == value).sum() / 2) / len(values))
    if len(percentiles) < MIN_METRICS:
        return None
    return round(10 * sum(percentiles) / len(percentiles), 1)


def height_inches(raw: str | None) -> int | None:
    if not raw:
        return None
    feet, inches = raw.split("-")
    return 12 * int(feet) + int(inches)


def combine_updates(combine: pl.DataFrame, prospects: list[dict], year: int) -> list[dict]:
    """One update per matched prospect. Name and school must both agree."""
    history = combine.with_columns(
        group=pl.col("pos").map_elements(position_group, return_dtype=pl.String)
    )
    tested = {
        (name_key(r["player_name"]), school_key(r["school"] or "")): r
        for r in combine.filter(pl.col("season") == year).to_dicts()
    }
    updates = []
    for prospect in prospects:
        row = tested.get((name_key(prospect["full_name"]), school_key(prospect["school"])))
        if row is None:
            continue
        measured = {m: row[m] for m in METRICS if row[m] is not None}
        score = athleticism_score(row, history)
        if score is not None:
            measured["athleticism_score"] = score
        values = {
            "combine_json": measured,
            "height_in": height_inches(row["ht"]),
            "weight_lb": int(row["wt"]) if row["wt"] else None,
            "forty_yd": row["forty"],
        }
        # A missing measurement never wipes one an admin entered.
        updates.append(
            {"id": prospect["id"], "values": {k: v for k, v in values.items() if v is not None}}
        )
    return updates


def unmatched(combine: pl.DataFrame, prospects: list[dict], year: int) -> list[str]:
    """Players at the combine who are not on our board, or are spelled differently there."""
    ours = {(name_key(p["full_name"]), school_key(p["school"])) for p in prospects}
    return [
        f"{r['player_name']} ({r['pos']}, {r['school']})"
        for r in combine.filter(pl.col("season") == year).sort("player_name").to_dicts()
        if (name_key(r["player_name"]), school_key(r["school"] or "")) not in ours
    ]


def main() -> None:
    args = parse_args("Sync combine results into prospects")
    db = connect(args.dry_run)
    combine = nfl.load_combine()
    count = combine.filter(pl.col("season") == DRAFT_YEAR).height
    print(f"{DRAFT_YEAR} combine: {count} players in nflverse.")
    prospects = db.select("prospects", order="id", draft_year=f"eq.{DRAFT_YEAR}") if db else []
    updates = combine_updates(combine, prospects, DRAFT_YEAR)
    print(f"Matched {len(updates)} of {len(prospects)} prospects.")
    # Until a real board is loaded, everyone would be missing.
    if any(not p["is_placeholder"] for p in prospects):
        missing = unmatched(combine, prospects, DRAFT_YEAR)
        if missing:
            print("At the combine but not on the board: " + "; ".join(missing))
    if db is None or args.dry_run:
        print("Dry run: nothing written to Supabase.")
        return
    for update in updates:
        db.update("prospects", update["values"], id=f"eq.{update['id']}")
    print(f"Updated {len(updates)} prospects.")


if __name__ == "__main__":
    main()
