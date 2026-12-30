"""Caches college season stats from CollegeFootballData.com for our prospects.

One request per stat category covers every school, so a weekly run costs about 40 calls a
month against the free tier's 1,000. Only prospects on our board are stored.
"""

import os
import sys
import time

import httpx

from common import DRAFT_YEAR, connect, name_key, parse_args, school_key

API_URL = "https://api.collegefootballdata.com"
CATEGORIES = (
    "passing", "rushing", "receiving", "defensive", "interceptions", "kicking", "punting",
)  # fmt: skip
PAUSE_SECONDS = 1.0
ATTEMPTS = 3


def fetch_stats(http: httpx.Client, year: int, category: str, pause: float) -> list[dict]:
    """One category for the whole season, retrying when the API is busy."""
    for attempt in range(1, ATTEMPTS + 1):
        response = http.get("/stats/player/season", params={"year": year, "category": category})
        if response.status_code != 429 and response.status_code < 500:
            break
        if attempt < ATTEMPTS:
            time.sleep(pause * 10**attempt)
    response.raise_for_status()
    time.sleep(pause)
    return response.json()


def number(raw: str) -> float | int:
    value = float(raw)
    return int(value) if value.is_integer() else value


def group_stats(rows: list[dict]) -> dict[tuple[str, str], dict[str, dict]]:
    """(name, school) to {category: {stat: value}}. Players who share both are dropped."""
    owners: dict[tuple[str, str], set[str]] = {}
    grouped: dict[tuple[str, str], dict[str, dict]] = {}
    for row in rows:
        key = (name_key(row["player"]), school_key(row["team"]))
        owners.setdefault(key, set()).add(str(row["playerId"]))
        stats = grouped.setdefault(key, {}).setdefault(row["category"], {})
        stats[row["statType"]] = number(row["stat"])
    return {key: stats for key, stats in grouped.items() if len(owners[key]) == 1}


def main() -> None:
    args = parse_args(
        "Cache college stats for prospects",
        ("--season", {"type": int, "default": DRAFT_YEAR - 1, "help": "college season"}),
    )
    db = connect(args.dry_run)
    key = os.environ.get("CFBD_API_KEY")
    if not key:
        if args.dry_run:
            print("CFBD_API_KEY is not set, so no stats were fetched.")
            return
        sys.exit("Set CFBD_API_KEY, or pass --dry-run.")

    prospects = db.select("prospects", order="id", draft_year=f"eq.{DRAFT_YEAR}") if db else []
    real = [p for p in prospects if not p["is_placeholder"]]
    if not real and not args.dry_run:
        print("The board has no real prospects yet, so no API calls were made.")
        return

    headers = {"Authorization": f"Bearer {key}"}
    with httpx.Client(base_url=API_URL, headers=headers, timeout=60) as http:
        rows = [
            row
            for category in CATEGORIES
            for row in fetch_stats(http, args.season, category, PAUSE_SECONDS)
        ]
    stats = group_stats(rows)
    print(f"{args.season}: {len(rows)} stat lines for {len(stats)} players.")
    matched = [
        (p, found)
        for p in real
        if (found := stats.get((name_key(p["full_name"]), school_key(p["school"]))))
    ]
    missing = [
        f"{p['full_name']} ({p['school']})" for p in real if p not in [m[0] for m in matched]
    ]
    print(f"Matched {len(matched)} of {len(real)} prospects.")
    if missing:
        print("No stats found for: " + ", ".join(missing))
    if db is None or args.dry_run:
        print("Dry run: nothing written to Supabase.")
        return
    for prospect, found in matched:
        seasons = {**prospect["college_stats_json"], str(args.season): found}
        db.update("prospects", {"college_stats_json": seasons}, id=f"eq.{prospect['id']}")
    print(f"Updated {len(matched)} prospects.")


if __name__ == "__main__":
    main()
