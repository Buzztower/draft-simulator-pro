"""Regrades saved mocks as their players' NFL seasons come in.

Each season after a mock's draft gets a row in mock_regrades: year 1, 2 and 3. A mocked player is
judged by the same scores as the GM grades, against what the pick spent on them usually returns.
Someone nobody drafted counts as zero.
"""

from collections import Counter
from collections.abc import Iterable
from datetime import UTC, datetime

import polars as pl

from common import connect, name_key, parse_args, school_key
from compute_gm_grades import load
from gm_model import GROUPS, WINDOWS, Model, grade

# Fewer picks than this and nflverse does not have the whole draft yet.
WHOLE_DRAFT = 200


class DraftClass:
    """Finds a mocked player among the players really drafted that year."""

    def __init__(self, picks: Iterable[dict], entered: Iterable[dict] = ()) -> None:
        self.picks = list(picks)
        by_slot = {p["pick"]: p for p in self.picks}
        # An admin already tied these to our board on draft night, which beats comparing names.
        self.by_prospect = {
            e["prospect_id"]: by_slot[e["overall_pick"]]
            for e in entered
            if e["prospect_id"]
            and e["overall_pick"] in by_slot
            and name_key(e["player_name"])
            == name_key(by_slot[e["overall_pick"]]["pfr_player_name"])
        }
        names = Counter(name_key(p["pfr_player_name"]) for p in self.picks)
        self.by_name = {name_key(p["pfr_player_name"]): p for p in self.picks}
        self.shared_names = {name for name, count in names.items() if count > 1}

    def find(self, mocked: dict) -> dict | None:
        known = self.by_prospect.get(mocked.get("prospectId"))
        if known:
            return known
        key = name_key(mocked["name"])
        school = school_key(mocked.get("school") or "")
        if key in self.shared_names:
            same = [
                p
                for p in self.picks
                if name_key(p["pfr_player_name"]) == key
                and school_key(p["college"] or "") == school
            ]
            return same[0] if len(same) == 1 else None
        return self.by_name.get(key)


def regrade(mock: dict, year: int, drafted: DraftClass, model: Model) -> dict | None:
    """One mock after `year` seasons. None when the user made no picks."""
    expected = model.expected[year]
    season = mock["draft_year"]
    scores = dict(
        model.scores[year].filter(pl.col("season") == season).select("pick", "index").rows()
    )
    rows = []
    for pick in mock["picks_json"]:
        if not pick.get("grade"):  # Only the user's own picks carry one.
            continue
        real = drafted.find(pick)
        group = GROUPS[real["position"]] if real else GROUPS[pick["position"]]
        usual = expected(pick["overall"], group)
        rows.append(
            {
                "overall": pick["overall"],
                "name": pick["name"],
                "position": pick["position"],
                "team": pick["team"],
                "realPick": real["pick"] if real else None,
                "realTeam": real["team"] if real else None,
                "index": float(scores.get(real["pick"], 0.0)) if real else 0.0,
                "expected": usual,
                "added": 0.0,
                "miss": float(expected.miss(usual)),
            }
        )
    for row in rows:
        row["added"] = row["index"] - row["expected"]
    result = grade(pl.DataFrame(rows))
    if result is None:
        return None
    ranked = sorted(rows, key=lambda row: row["added"])
    now = season + year - 1
    return {
        "regrade_season": now,
        "score": result.score,
        "grade_letter": result.letter,
        "breakdown_json": {
            "year": year,
            # Every regrade here is an early one. This says the season itself is still going.
            "inProgress": now > model.last_complete,
            "delta": None
            if mock["grade_score"] is None
            else round(result.score - float(mock["grade_score"]), 1),
            "steal": ranked[-1]["overall"] if ranked[-1]["added"] > 0 else None,
            "bust": ranked[0]["overall"] if ranked[0]["added"] < 0 else None,
            "picks": [
                {
                    **{k: row[k] for k in
                       ("overall", "name", "position", "team", "realPick", "realTeam")},
                    "actual": round(row["index"]),
                    "expected": round(row["expected"]),
                }
                for row in rows
            ],
        },
    }  # fmt: skip


def main() -> None:
    args = parse_args("Regrade saved mocks")
    db = connect(args.dry_run)
    picks, model = load()
    if db is None:
        print("Nothing to regrade without a database.")
        return
    done = 0
    for season in sorted(set(picks["season"].unique()) & draft_years(db)):
        real = picks.filter(pl.col("season") == season).to_dicts()
        if len(real) < WHOLE_DRAFT:
            print(f"{season}: only {len(real)} picks known, skipped.")
            continue
        entered = db.select("real_draft_picks", order="overall_pick", season=f"eq.{season}")
        drafted = DraftClass(real, entered)
        years = [y for y in WINDOWS if season + y - 1 <= model.last_season]
        rows, unmatched = [], Counter()
        for mock in db.select("mocks", order="id", draft_year=f"eq.{season}"):
            for year in years:
                result = regrade(mock, year, drafted, model)
                if result:
                    rows.append({"mock_id": mock["id"], **result})
            unmatched.update(
                p["name"] for p in mock["picks_json"] if p.get("grade") and not drafted.find(p)
            )
        print(f"{season}: {len(rows)} regrades over years {years}.")
        if unmatched:
            # Worth a look: a spelling nobody caught would count against the user.
            names = ", ".join(f"{name} ({count})" for name, count in unmatched.most_common(20))
            print(f"  Not found among drafted players: {names}")
        if not args.dry_run and rows:
            now = datetime.now(UTC).isoformat()
            db.upsert(
                "mock_regrades",
                [{**row, "computed_at": now} for row in rows],
                on_conflict="mock_id,regrade_season",
            )
        done += len(rows)
    print(f"{'Dry run: would save' if args.dry_run else 'Saved'} {done} regrades.")


def draft_years(db) -> set[int]:
    """The draft years anyone has mocked."""
    return {row["draft_year"] for row in db.select("mocks", order="id", select="draft_year")}


if __name__ == "__main__":
    main()
