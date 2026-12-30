"""Fits our trade value curve from what drafted players went on to do.

Outcome = 0.60 * w_av + 0.25 * (30 * snap share, first 3 seasons)
        + 0.15 * (4 * Pro Bowls + 8 * All-Pros)

nflverse snap counts start in 2012. The outcome is a weighted sum, so each part is
averaged per pick over the classes that have it: w_av and honors over 2007 to 2023, snap
share over 2012 to 2023.
"""

import json
from datetime import UTC, datetime
from pathlib import Path

import nflreadpy as nfl
import numpy as np
import polars as pl
from scipy.optimize import curve_fit

from common import HERE, connect, parse_args

FIRST_CLASS, LAST_CLASS = 2007, 2023
FIRST_SNAP_SEASON = 2012
CAREER_WINDOW = 3
LAST_PICK = 262
TOP_VALUE, FLOOR_VALUE = 1000.0, 5.0
CURVE_VERSION = f"v1-{FIRST_CLASS}-{LAST_CLASS}"
ENGINE_FILE = HERE.parents[1] / "src/lib/engine/tradeCurveParams.json"
PICKS = np.arange(1, LAST_PICK + 1, dtype=float)


def snap_shares(snaps: pl.DataFrame, picks: pl.DataFrame) -> pl.DataFrame:
    """Share of the team's offensive or defensive snaps over a player's first 3 seasons."""
    # Every club plays the same number of games in a season, byes aside.
    season_games = (
        snaps.group_by("season", "team")
        .agg(pl.col("game_id").n_unique().alias("games"))
        .group_by("season")
        .agg(pl.col("games").max())
    )
    per_season = (
        snaps.with_columns(
            share=pl.max_horizontal(
                pl.col("offense_pct").fill_null(0), pl.col("defense_pct").fill_null(0)
            )
        )
        .group_by("pfr_player_id", "season")
        .agg(pl.col("share").sum())
        .join(season_games, on="season")
        .with_columns(share=pl.col("share") / pl.col("games"))
    )
    return (
        picks.select("season", "pick", "pfr_player_id")
        .join(per_season.rename({"season": "played"}), on="pfr_player_id", how="left")
        .with_columns(
            share=pl.when(
                pl.col("played").is_between(pl.col("season"), pl.col("season") + CAREER_WINDOW - 1)
            )
            .then(pl.col("share"))
            .otherwise(0.0)
        )
        .group_by("season", "pick")
        .agg((pl.col("share").sum() / CAREER_WINDOW).clip(0, 1).alias("snap_share"))
    )


def outcomes_by_pick(picks: pl.DataFrame, snaps: pl.DataFrame) -> pl.DataFrame:
    """Average outcome and w_av at each slot. A player who never played counts as zero."""
    classes = picks.filter(
        pl.col("season").is_between(FIRST_CLASS, LAST_CLASS) & (pl.col("pick") <= LAST_PICK)
    ).with_columns(pl.col("w_av", "probowls", "allpro").fill_null(0))
    careers = classes.group_by("pick").agg(
        pl.len().alias("players"),
        pl.col("w_av").mean(),
        (4 * pl.col("probowls") + 8 * pl.col("allpro")).mean().alias("honors"),
    )
    shares = (
        snap_shares(snaps, classes.filter(pl.col("season") >= FIRST_SNAP_SEASON))
        .group_by("pick")
        .agg(pl.col("snap_share").mean())
    )
    return (
        careers.join(shares, on="pick", how="left")
        .sort("pick")
        .with_columns(
            outcome=0.60 * pl.col("w_av")
            + 0.25 * 30 * pl.col("snap_share")
            + 0.15 * pl.col("honors")
        )
    )


def blend(pick, a, b, c, d):
    """Power law plus exponential. Strictly decreasing while every parameter is positive."""
    return a * np.power(pick, -b) + c * np.exp(-d * pick)


def fit(pick: np.ndarray, target: np.ndarray, players: np.ndarray) -> np.ndarray:
    params, _ = curve_fit(
        blend,
        pick,
        target,
        p0=(target.max() / 2, 0.3, target.max() / 2, 0.01),
        # Slots with fewer players are noisier.
        sigma=1 / np.sqrt(players),
        bounds=([1e-6] * 4, [np.inf, 3, np.inf, 1]),
        max_nfev=20_000,
    )
    return params


def normalise(raw: np.ndarray) -> np.ndarray:
    return FLOOR_VALUE + (TOP_VALUE - FLOOR_VALUE) * (raw - raw[-1]) / (raw[0] - raw[-1])


def compute(picks: pl.DataFrame, snaps: pl.DataFrame) -> tuple[pl.DataFrame, np.ndarray]:
    data = outcomes_by_pick(picks, snaps)
    slot, players = data["pick"].to_numpy().astype(float), data["players"].to_numpy()
    params = fit(slot, data["outcome"].to_numpy(), players)
    # Rounded first, so the engine file and the table hold exactly the same curve.
    params = np.array([float(f"{p:.8g}") for p in params])
    expected_wav = blend(PICKS, *fit(slot, data["w_av"].to_numpy(), players))
    curve = pl.DataFrame(
        {
            "overall_pick": PICKS.astype(int),
            "value_points": normalise(blend(PICKS, *params)).round(2),
            "expected_wav": expected_wav.round(2),
        }
    )
    return curve, params


def main() -> None:
    args = parse_args(
        "Compute trade_value_curve",
        ("--write-engine", {"action": "store_true", "help": f"also rewrite {ENGINE_FILE.name}"}),
    )
    db = connect(args.dry_run)
    curve, params = compute(
        nfl.load_draft_picks(),
        nfl.load_snap_counts(list(range(FIRST_SNAP_SEASON, LAST_CLASS + CAREER_WINDOW))).filter(
            pl.col("game_type") == "REG"
        ),
    )
    a, b, c, d = (float(p) for p in params)
    print(f"{CURVE_VERSION}: {a:.4g} * pick^-{b:.4g} + {c:.4g} * e^(-{d:.4g} * pick)")
    with pl.Config(tbl_rows=40, tbl_hide_dataframe_shape=True, tbl_hide_column_data_types=True):
        print(curve.head(32))
        print(curve.filter(pl.col("overall_pick").is_in([33, 64, 100, 150, 200, 262])))

    if args.write_engine:
        write_engine(ENGINE_FILE, a, b, c, d)
        print(f"Wrote {ENGINE_FILE.name}")
    if db is None or args.dry_run:
        print("Dry run: nothing written to Supabase.")
        return
    computed_at = datetime.now(UTC).isoformat()
    db.upsert(
        "trade_value_curve",
        [
            {**row, "curve_version": CURVE_VERSION, "computed_at": computed_at}
            for row in curve.to_dicts()
        ],
        on_conflict="overall_pick",
    )
    print(f"Upserted {curve.height} picks.")


def write_engine(path: Path, a: float, b: float, c: float, d: float) -> None:
    payload = {
        "version": CURVE_VERSION, "a": a, "b": b, "c": c, "d": d,
        "lastPick": LAST_PICK, "topValue": TOP_VALUE, "floorValue": FLOOR_VALUE,
    }  # fmt: skip
    path.write_text(json.dumps(payload, indent=2) + "\n")


if __name__ == "__main__":
    main()
