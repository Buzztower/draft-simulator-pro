"""Grades every NFL GM since 2007 on how their draft picks turned out.

Loads real_draft_picks and gm_tenures, then fills gm_grades_cache (one row per tenure and class,
plus a rollup) and gm_report_cards (one document per person, which the site reads).
The model is in gm_model.py.
"""

import json
from datetime import UTC, datetime
from pathlib import Path

import nflreadpy as nfl
import polars as pl

from common import HERE, connect, name_key, parse_args, position_group, team_code
from compute_trade_curve import snap_shares
from gm_model import (
    CAREER,
    FIRST_CLASS,
    FIRST_SNAP_CLASS,
    WINDOWS,
    Model,
    build,
    grade,
    is_provisional,
    with_groups,
)
from gm_tenures import Tenure, read_tenures
from seed_gm_tenures import seed

BASELINE_FILE = HERE.parents[1] / "src/lib/gm/baseline.json"
SHOWN_PICKS = 5


def load(last: int | None = None) -> tuple[pl.DataFrame, Model]:
    """Drafted players since 2007 and the fitted model, from nflverse."""
    season = last or nfl.get_current_season()
    snaps = nfl.load_snap_counts(list(range(FIRST_SNAP_CLASS, season + 1))).filter(
        pl.col("game_type") == "REG"
    )
    stats = nfl.load_player_stats(list(range(FIRST_SNAP_CLASS, season + 1)), summary_level="reg")
    # A season nobody has played yet would say nothing about its rookies.
    last_season = int(snaps["season"].max())
    games = nfl.load_schedules([last_season]).filter(pl.col("game_type") == "REG")
    over = games.height > 0 and games["result"].null_count() == 0
    last_complete = last_season if over else last_season - 1

    picks = with_groups(
        nfl.load_draft_picks()
        .filter(pl.col("season").is_between(FIRST_CLASS, last_season))
        .with_columns(
            team=pl.col("team").map_elements(team_code, return_dtype=pl.String),
            epa_total=pl.lit(None, dtype=pl.Float64),
        )
    )
    epa = (
        stats.group_by(pl.col("player_id").alias("gsis_id"))
        .agg(
            sum(pl.col(c).fill_null(0) for c in ("passing_epa", "rushing_epa", "receiving_epa"))
            .sum()
            .alias("epa_total")
        )
        .filter(pl.col("epa_total") != 0)
    )
    picks = picks.drop("epa_total").join(epa, on="gsis_id", how="left").join(
        snap_shares(snaps, picks), on=["season", "pick"], how="left"
    )  # fmt: skip
    return picks.sort("season", "pick"), build(picks, snaps, stats, last_complete, last_season)


def judged(picks: pl.DataFrame, model: Model) -> dict[int, pl.DataFrame]:
    """Every pick's value added, by window. Key -1 is the view each class is judged on today."""
    details = picks.select("season", "pick", "round", "team", "pfr_player_name")
    views = {
        window: model.value_added(picks, window).join(details, on=["season", "pick"])
        for window in (CAREER, *WINDOWS)
    }
    today = [
        views[model.window_for(season)].filter(pl.col("season") == season)
        for season in picks["season"].unique().sort()
    ]
    views[-1] = pl.concat(today).sort("season", "pick")
    return views


def rollup(rows: pl.DataFrame) -> dict | None:
    result = grade(rows)
    if result is None:
        return None
    return {
        "picks": result.picks,
        "perPick": round(result.per_pick, 1),
        # One typical swing of luck over this many picks at these slots.
        "luck": round(float((rows["miss"] ** 2).sum() ** 0.5) / result.picks, 1),
        "hitRate": round(result.hits / result.picks, 3),
        "score": result.score,
        "grade": result.letter,
    }


def drafted_by(rows: pl.DataFrame, tenures: list[Tenure]) -> pl.DataFrame:
    mine = pl.any_horizontal(
        (pl.col("team") == t.team) & pl.col("season").is_between(t.first, t.last or 9999)
        for t in tenures
    )
    return rows.filter(mine)


def pick_line(row: dict) -> dict:
    return {
        "season": row["season"], "overall": row["pick"], "team": row["team"],
        "name": row["pfr_player_name"], "group": row["group"],
        "actual": round(row["index"]), "expected": round(row["expected"]),
    }  # fmt: skip


def report(tenures: list[Tenure], views: dict[int, pl.DataFrame], model: Model) -> dict | None:
    """The whole report card of one person. None before their first class has played."""
    rows = drafted_by(views[-1], tenures)
    if rows.is_empty():
        return None
    settled = rows.filter(
        ~pl.col("season").map_elements(
            lambda season: is_provisional(season, model.last_complete), return_dtype=pl.Boolean
        )
    )
    # The lists below mix no early scores into finished ones when there are finished ones.
    basis = rows if settled.is_empty() else settled
    classes = []
    for (season, team), group in rows.group_by("season", "team", maintain_order=True):
        early = {
            str(window): result["grade"]
            for window in WINDOWS
            if (
                result := rollup(
                    views[window].filter((pl.col("season") == season) & (pl.col("team") == team))
                )
            )
        }
        classes.append(
            {
                "season": season, "team": team, "years": early,
                "provisional": is_provisional(season, model.last_complete), **rollup(group),
            }
        )  # fmt: skip
    rounds = basis.group_by("round").agg(
        pl.len().alias("picks"), pl.col("index").mean(), pl.col("expected").mean()
    )
    return {
        "slug": tenures[0].slug,
        "name": tenures[0].name,
        "active": any(t.active for t in tenures),
        "lastComplete": model.last_complete,
        "tenures": [
            {
                "team": t.team, "first": t.first, "last": t.last, "control": t.control,
                "authority": t.authority, "sourceUrl": t.source_url,
                "announcementUrl": t.announcement_url, "notes": t.notes,
            }
            for t in sorted(tenures, key=lambda t: (t.first, t.team))
        ],
        "settled": rollup(settled),
        "all": rollup(rows),
        "classes": classes[::-1],
        "rounds": [
            {
                "round": r["round"], "picks": r["picks"],
                "actual": round(r["index"]), "expected": round(r["expected"]),
            }
            for r in rounds.sort("round").to_dicts()
        ],
        "positions": sorted(
            (
                {"group": name, "picks": g.height, "perPick": round(g["added"].mean(), 1)}
                for (name,), g in basis.group_by("group")
            ),
            key=lambda p: (-p["perPick"], p["group"]),
        ),
        "best": [
            pick_line(r)
            for r in basis.filter(pl.col("added") > 0)
            .sort("added", descending=True)
            .head(SHOWN_PICKS)
            .to_dicts()
        ],
        "worst": [
            pick_line(r)
            for r in basis.filter(pl.col("added") < 0).sort("added").head(SHOWN_PICKS).to_dicts()
        ],
    }  # fmt: skip


def reports(tenures: list[Tenure], views: dict[int, pl.DataFrame], model: Model) -> list[dict]:
    people: dict[str, list[Tenure]] = {}
    for tenure in tenures:
        people.setdefault(tenure.slug, []).append(tenure)
    cards = [card for mine in people.values() if (card := report(mine, views, model))]
    return sorted(cards, key=lambda c: (-(c["settled"] or {"score": -1})["score"], c["slug"]))


def cache_rows(stored: list[dict], tenures: list[Tenure], view: pl.DataFrame, model: Model):
    """gm_grades_cache: each tenure's classes, and its rollup under a null season."""
    by_key = {(t.team, t.name, t.first): t for t in tenures}
    for row in stored:
        mine = drafted_by(view, [by_key[row["team_code"], row["gm_name"], row["start_season"]]])
        seasons = [(s, mine.filter(pl.col("season") == s)) for s in mine["season"].unique().sort()]
        for season, picks in [*seasons, (None, mine)]:
            result = grade(picks)
            if result is None:
                continue
            newest = season or mine["season"].max()
            yield {
                "gm_tenure_id": row["id"],
                "season": season,
                "picks_count": result.picks,
                "expected_value_sum": round(result.expected, 2),
                "actual_value_sum": round(result.actual, 2),
                "value_added_per_pick": round(result.per_pick, 3),
                "hit_rate": round(result.hits / result.picks, 4),
                "grade_letter": result.letter,
                "is_provisional": is_provisional(newest, model.last_complete),
            }


def outcome_rows(picks: pl.DataFrame) -> list[dict]:
    return [
        {
            "season": r["season"], "round": r["round"], "overall_pick": r["pick"],
            "team_code": r["team"], "player_name": r["pfr_player_name"],
            "position": position_group(r["position"]), "school": r["college"],
            "nflverse_gsis_id": r["gsis_id"], "pfr_player_id": r["pfr_player_id"],
            "w_av": r["w_av"], "games": r["games"],
            "seasons_played": max(0, r["to"] - r["season"] + 1) if r["to"] else None,
            "pro_bowls": r["probowls"] or 0, "all_pros": r["allpro"] or 0,
            "snap_pct_avg": round(r["snap_share"], 4) if r["season"] >= FIRST_SNAP_CLASS else None,
            "epa_total": round(r["epa_total"], 2) if r["epa_total"] is not None else None,
            "source": "nflverse",
        }
        for r in picks.to_dicts()
    ]  # fmt: skip


def save_picks(db, rows: list[dict]) -> None:
    """Older drafts are copied whole. Picks an admin entered keep what they say, and only gain
    their outcome when both lists name the same player."""
    manual = {
        (p["season"], p["overall_pick"]): p
        for p in db.select("real_draft_picks", order="id", source="eq.manual")
    }
    db.upsert(
        "real_draft_picks",
        [r for r in rows if (r["season"], r["overall_pick"]) not in manual],
        on_conflict="season,overall_pick",
    )
    outcome = ("w_av", "games", "seasons_played", "pro_bowls", "all_pros", "snap_pct_avg",
               "epa_total", "nflverse_gsis_id", "pfr_player_id")  # fmt: skip
    for row in rows:
        entered = manual.get((row["season"], row["overall_pick"]))
        if entered and name_key(entered["player_name"]) == name_key(row["player_name"]):
            db.update("real_draft_picks", {k: row[k] for k in outcome}, id=f"eq.{entered['id']}")


def write_baseline(path: Path, cards: list[dict], league: dict) -> None:
    lines = ",\n".join(json.dumps(c, ensure_ascii=False, separators=(",", ":")) for c in cards)
    path.parent.mkdir(exist_ok=True)
    path.write_text(f'{{"league":{json.dumps(league)},"reports":[\n{lines}\n]}}\n')


def print_ranking(cards: list[dict], count: int = 10) -> None:
    ranked = [c for c in cards if c["settled"] and c["settled"]["picks"] >= 20][:count]
    print(f"Top {count}, classes with three full seasons, at least 20 picks:")
    for place, card in enumerate(ranked, 1):
        r = card["settled"]
        teams = "/".join(dict.fromkeys(t["team"] for t in card["tenures"]))
        print(
            f"{place:>3}  {card['name']:<20} {teams:<8} {r['grade']:<2} {r['score']:>5}"
            f"  {r['perPick']:>+6.1f} per pick  {r['hitRate']:>4.0%} hits  {r['picks']:>3} picks"
        )


def main() -> None:
    args = parse_args(
        "Grade NFL GMs",
        ("--write-baseline", {"action": "store_true", "help": "rewrite the site's bundled copy"}),
    )
    db = connect(args.dry_run)
    picks, model = load()
    views = judged(picks, model)
    tenures = read_tenures()
    cards = reports(tenures, views, model)
    now = datetime.now(UTC).isoformat()
    waiting = [
        s
        for s in range(FIRST_CLASS, model.last_season + 1)
        if is_provisional(s, model.last_complete)
    ]
    print(f"{picks.height} picks, {len(cards)} people. Provisional classes: {waiting}")
    print_ranking(cards)

    if args.write_baseline:
        write_baseline(BASELINE_FILE, cards, {"computedAt": now[:10]})
        print(f"Wrote {BASELINE_FILE.name}")
    if db is None or args.dry_run:
        print("Dry run: nothing written to Supabase.")
        return
    save_picks(db, outcome_rows(picks))
    grades = [
        {**row, "computed_at": now} for row in cache_rows(seed(db), tenures, views[-1], model)
    ]
    db.upsert("gm_grades_cache", grades, on_conflict="gm_tenure_id,season")
    db.delete("gm_grades_cache", computed_at=f"lt.{now}")
    db.upsert(
        "gm_report_cards",
        [{"slug": c["slug"], "report_json": c, "computed_at": now} for c in cards],
        on_conflict="slug",
    )
    db.delete("gm_report_cards", computed_at=f"lt.{now}")
    print(f"Saved {len(grades)} class and tenure grades and {len(cards)} report cards.")


if __name__ == "__main__":
    main()
