"""Loads data/gm_tenures.csv into gm_tenures. The file is the source: rows it drops are deleted."""

import sys

from common import DRAFT_YEAR, connect, parse_args
from gm_tenures import problems, read_tenures


def tenure_rows(tenures) -> list[dict]:
    return [
        {
            "team_code": t.team,
            "gm_name": t.name,
            "slug": t.slug,
            "start_season": t.first,
            "end_season": t.last,
            "is_active": t.active,
            "control_type": t.control,
            "authority": t.authority,
            "source_url": t.source_url,
            "announcement_url": t.announcement_url,
            "notes": t.notes,
        }
        for t in tenures
    ]


def seed(db) -> list[dict]:
    """Returns the stored rows, ids included."""
    rows = tenure_rows(read_tenures())
    db.upsert("gm_tenures", rows, on_conflict="team_code,gm_name,start_season")
    key = ("team_code", "gm_name", "start_season")
    wanted = {tuple(row[k] for k in key) for row in rows}
    stored = db.select("gm_tenures", order="id")
    stale = [row["id"] for row in stored if tuple(row[k] for k in key) not in wanted]
    if stale:
        db.delete("gm_tenures", id=f"in.({','.join(map(str, stale))})")
    return [row for row in stored if row["id"] not in stale]


def main() -> None:
    args = parse_args("Load GM tenures")
    db = connect(args.dry_run)
    tenures = read_tenures()
    # The season before the coming draft is the last one that has been held.
    wrong = problems(tenures, DRAFT_YEAR - 1)
    if wrong:
        sys.exit("\n".join(["data/gm_tenures.csv has problems:", *wrong]))
    people = len({t.name for t in tenures})
    print(f"{len(tenures)} tenures, {people} people, every team covered since 2007.")
    unclear = [f"{t.team} {t.name}" for t in tenures if t.authority == "unclear"]
    print(f"Unclear who made the picks: {', '.join(unclear)}")
    if db is None or args.dry_run:
        print("Dry run: nothing written to Supabase.")
        return
    print(f"Saved {len(seed(db))} tenures.")


if __name__ == "__main__":
    main()
