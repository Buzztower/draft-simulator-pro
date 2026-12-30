"""How drafted players turned out, against what their draft slot and position usually return.

Every score is an index inside one draft class: 100 is that class's average drafted player.
That lets a 2010 class, whose players have finished their careers, sit beside a 2023 class, and
it is why nothing here needs snap counts from before 2013, when nflverse's start.

  * Career: the outcome the trade value curve uses (0.60 w_av, 0.25 playing time, 0.15 honors).
    Used once a class has played FULL_SEASONS complete seasons. w_av has no season-by-season
    history in nflverse, so it cannot describe a player "after year 2".
  * Year 1, 2 and 3: 0.50 share of snaps, 0.20 games played, 0.30 production percentile at the
    position. Used for younger classes, which are provisional.

The expected index for a pick is one falling curve over all picks, times how that position has
done near that slot. Value added is actual minus expected.
"""

from dataclasses import dataclass, replace

import numpy as np
import polars as pl

from compute_trade_curve import blend, fit, snap_shares

FIRST_CLASS = 2007
# nflverse has a file for 2012, but it is empty.
FIRST_SNAP_CLASS = 2013
FULL_SEASONS = 3
WINDOWS = (1, 2, 3)
CAREER = 0

GROUPS = {
    "QB": "QB", "RB": "RB", "HB": "RB", "FB": "RB", "WR": "WR", "TE": "TE",
    "T": "OL", "OT": "OL", "G": "OL", "OG": "OL", "C": "OL", "OL": "OL", "IOL": "OL",
    "DE": "DL", "DT": "DL", "NT": "DL", "DL": "DL", "EDGE": "DL",
    "LB": "LB", "OLB": "LB", "ILB": "LB",
    "CB": "DB", "S": "DB", "SAF": "DB", "FS": "DB", "SS": "DB", "DB": "DB", "CB/WR": "DB",
    "K": "ST", "P": "ST", "LS": "ST",
}  # fmt: skip
# nflverse has no box score for blockers, and only totals of another kind for kickers.
NO_PRODUCTION = ("OL", "ST")

SNAPS, GAMES, PRODUCTION = 0.5, 0.2, 0.3
# How far a neighbouring pick counts when judging a position, as a ratio of (pick + 10).
SPREAD = 0.35
# Players' worth of evidence that a position is like any other, before its own record counts.
PRIOR_PICKS = 12.0


def with_groups(picks: pl.DataFrame) -> pl.DataFrame:
    unknown = set(picks["position"].drop_nulls().unique()) - GROUPS.keys()
    if unknown:
        raise ValueError(f"Unknown positions {sorted(unknown)}")
    return picks.with_columns(group=pl.col("position").replace_strict(GROUPS))


def index_in_class(scores: pl.DataFrame, column: str) -> pl.Expr:
    """100 is the class average. A class nobody has played from yet is all 100."""
    mean = pl.col(column).mean().over("season")
    return pl.when(mean > 0).then(100 * pl.col(column) / mean).otherwise(100.0).alias("index")


def career_scores(picks: pl.DataFrame, snaps: pl.DataFrame) -> pl.DataFrame:
    """season, pick, index. A player who never appeared counts as zero."""
    rows = picks.join(snap_shares(snaps, picks), on=["season", "pick"], how="left").with_columns(
        pl.col("w_av", "probowls", "allpro", "snap_share").fill_null(0)
    )
    rows = rows.with_columns(
        raw=0.60 * pl.col("w_av")
        + 0.25 * 30 * pl.when(pl.col("season") >= FIRST_SNAP_CLASS).then("snap_share").otherwise(0)
        + 0.15 * (4 * pl.col("probowls") + 8 * pl.col("allpro"))
    )
    return rows.select("season", "pick", index_in_class(rows, "raw"))


def season_lines(snaps: pl.DataFrame, stats: pl.DataFrame, picks: pl.DataFrame) -> pl.DataFrame:
    """One row per drafted player and season played: snap share, games share, production."""
    team_games = (
        snaps.group_by("season", "team")
        .agg(pl.col("game_id").n_unique().alias("games"))
        .group_by("season")
        .agg(pl.col("games").max().alias("team_games"))
    )
    offense, defense = pl.col("offense_pct").fill_null(0), pl.col("defense_pct").fill_null(0)
    playing = (
        snaps.group_by("pfr_player_id", "season")
        .agg(
            pl.max_horizontal(offense, defense).sum().alias("snap_sum"),
            pl.col("game_id").n_unique().alias("played"),
        )
        .join(team_games, on="season")
        .select(
            "pfr_player_id",
            pl.col("season").alias("year"),
            (pl.col("snap_sum") / pl.col("team_games")).clip(0, 1).alias("snap"),
            (pl.col("played") / pl.col("team_games")).clip(0, 1).alias("avail"),
        )
    )
    epa = sum(pl.col(c).fill_null(0) for c in ("passing_epa", "rushing_epa", "receiving_epa"))
    defending = (
        pl.col("def_tackles_solo").fill_null(0)
        + 0.5 * pl.col("def_tackle_assists").fill_null(0)
        + 4 * pl.col("def_sacks").fill_null(0)
        + pl.col("def_qb_hits").fill_null(0)
        + 2 * pl.col("def_pass_defended").fill_null(0)
        + 4 * pl.col("def_interceptions").fill_null(0)
        + 3 * pl.col("def_fumbles_forced").fill_null(0)
    )
    output = (
        stats.group_by("player_id", "season")
        .agg(epa.sum().alias("epa"), defending.sum().alias("defending"))
        .join(team_games, on="season")
        .select(
            pl.col("player_id").alias("gsis_id"),
            pl.col("season").alias("year"),
            (pl.col("epa") / pl.col("team_games")).alias("epa"),
            (pl.col("defending") / pl.col("team_games")).alias("defending"),
        )
    )
    drafted = picks.select("season", "pick", "group", "pfr_player_id", "gsis_id")
    years = pl.DataFrame({"year": team_games["season"]})
    return (
        drafted.join(years, how="cross")
        .filter(pl.col("year") >= pl.col("season"))
        .join(playing, on=["pfr_player_id", "year"], how="left")
        .join(output, on=["gsis_id", "year"], how="left")
        .with_columns(pl.col("snap", "avail").fill_null(0))
        .with_columns(
            production=pl.when(pl.col("group").is_in(["DL", "LB", "DB"]))
            .then("defending")
            .otherwise("epa")
        )
        .select("season", "pick", "group", "year", "snap", "avail", "production")
    )


def window_scores(lines: pl.DataFrame, window: int, reference: tuple[int, int]) -> pl.DataFrame:
    """season, pick, index over the first `window` seasons, for classes that have started them."""
    last_year = lines["year"].max()
    rows = (
        lines.filter(
            (pl.col("season") >= FIRST_SNAP_CLASS)
            & (pl.col("season") + window - 1 <= last_year)
            & (pl.col("year") < pl.col("season") + window)
        )
        .group_by("season", "pick", "group")
        .agg(
            pl.col("snap").sum() / window,
            pl.col("avail").sum() / window,
            pl.col("production").sum(),
            pl.col("production").is_not_null().any().alias("appeared"),
        )
        .sort("season", "pick")
    )
    share = np.zeros(rows.height)
    group, seasons = rows["group"].to_numpy(), rows["season"].to_numpy()
    production, appeared = rows["production"].to_numpy(), rows["appeared"].to_numpy()
    known = (seasons >= reference[0]) & (seasons <= reference[1]) & appeared
    for name in set(group.tolist()) - set(NO_PRODUCTION):
        here = (group == name) & appeared
        peers = np.sort(production[known & (group == name)])
        if len(peers):
            share[here] = np.searchsorted(peers, production[here], side="right") / len(peers)
    snap, avail = rows["snap"].to_numpy(), rows["avail"].to_numpy()
    raw = np.where(
        group == "ST",
        avail,
        np.where(
            group == "OL",
            (SNAPS + PRODUCTION) * snap + GAMES * avail,
            SNAPS * snap + GAMES * avail + PRODUCTION * share,
        ),
    )
    rows = rows.with_columns(raw=pl.Series(raw))
    return rows.select("season", "pick", index_in_class(rows, "raw"))


@dataclass(frozen=True)
class Expected:
    """E[index | pick, position group]."""

    params: np.ndarray
    slots: np.ndarray
    groups: np.ndarray
    actual: np.ndarray
    top: float
    # Typical miss at an expected index e is spread[0] * e ** spread[1]: early picks swing more.
    spread: tuple[float, float]

    def miss(self, expected: np.ndarray) -> np.ndarray:
        return self.spread[0] * np.maximum(expected, 1.0) ** self.spread[1]

    def base(self, pick: np.ndarray) -> np.ndarray:
        return blend(np.asarray(pick, dtype=float), *self.params)

    def __call__(self, pick: int, group: str) -> float:
        mine = self.groups == group
        distance = np.log((self.slots[mine] + 10) / (pick + 10)) / SPREAD
        weight = np.exp(-0.5 * distance**2)
        usual = self.base(self.slots[mine])
        ratio = (weight @ self.actual[mine] + PRIOR_PICKS * self.base(pick)) / (
            weight @ usual + PRIOR_PICKS * self.base(pick)
        )
        return float(np.clip(self.base(pick) * ratio, 0.0, self.top))


def fit_expected(picks: pl.DataFrame, scores: pl.DataFrame, classes: tuple[int, int]) -> Expected:
    data = scores.join(picks.select("season", "pick", "group"), on=["season", "pick"]).filter(
        pl.col("season").is_between(*classes)
    )
    by_pick = data.group_by("pick").agg(pl.col("index").mean(), pl.len().alias("n")).sort("pick")
    params = fit(
        by_pick["pick"].to_numpy().astype(float),
        by_pick["index"].to_numpy(),
        by_pick["n"].to_numpy(),
    )
    curve = Expected(
        params,
        data["pick"].to_numpy().astype(float),
        data["group"].to_numpy(),
        data["index"].to_numpy(),
        float(data["index"].max()),
        (1.0, 0.0),
    )
    usual = np.array([curve(pick, group) for pick, group in data.select("pick", "group").rows()])
    return replace(curve, spread=fit_spread(usual, data["index"].to_numpy() - usual))


def fit_spread(expected: np.ndarray, added: np.ndarray) -> tuple[float, float]:
    """How big misses get as expectations rise, from eight equal bins."""
    bins = np.array_split(np.argsort(expected, kind="stable"), 8)
    slope, start = np.polyfit(
        [np.log(expected[b].mean()) for b in bins], [np.log(added[b].std()) for b in bins], 1
    )
    return float(np.exp(start)), float(slope)


def full_seasons(season: int, last_complete: int) -> int:
    return max(0, last_complete - season + 1)


def is_provisional(season: int, last_complete: int) -> bool:
    return full_seasons(season, last_complete) < FULL_SEASONS


@dataclass(frozen=True)
class Model:
    """Scores and expectations for the career view and each early window."""

    scores: dict[int, pl.DataFrame]
    expected: dict[int, Expected]
    last_complete: int
    last_season: int

    def window_for(self, season: int) -> int:
        """The view a class is judged on today."""
        if not is_provisional(season, self.last_complete):
            return CAREER
        return min(FULL_SEASONS, self.last_season - season + 1)

    def value_added(self, picks: pl.DataFrame, window: int) -> pl.DataFrame:
        rows = picks.select("season", "pick", "group").join(
            self.scores[window], on=["season", "pick"]
        )
        expected = [
            self.expected[window](pick, group)
            for pick, group in rows.select("pick", "group").rows()
        ]
        return rows.with_columns(expected=pl.Series(expected, dtype=pl.Float64)).with_columns(
            added=pl.col("index") - pl.col("expected"),
            miss=pl.Series(self.expected[window].miss(np.array(expected)), dtype=pl.Float64),
        )


# Same cutoffs as src/lib/engine/gradeMock.ts, which a test checks. 75 is average there too.
CUTOFFS = [
    (95, "A+"), (90, "A"), (86, "A-"), (82, "B+"), (77, "B"), (73, "B-"),
    (69, "C+"), (64, "C"), (60, "C-"), (56, "D+"), (52, "D"), (48, "D-"),
]  # fmt: skip
AVERAGE = 75.0
POINTS_PER_LUCK = 10.0


def letter_for(score: float) -> str:
    return next((letter for least, letter in CUTOFFS if score >= least), "F")


@dataclass(frozen=True)
class Grade:
    picks: int
    expected: float
    actual: float
    hits: int
    score: float
    letter: str

    @property
    def per_pick(self) -> float:
        return (self.actual - self.expected) / self.picks


def grade(rows: pl.DataFrame) -> Grade | None:
    """Grades any set of picks from value_added().

    A handful of picks can land far from average by luck alone, so the distance is measured
    against the luck you would expect from that many picks at those slots. One such step is worth
    ten points. A short record therefore stays near 75 unless it is extreme.
    """
    if rows.is_empty():
        return None
    added = rows["added"].sum()
    luck = float(np.sqrt((rows["miss"] ** 2).sum()))
    score = round(float(np.clip(AVERAGE + POINTS_PER_LUCK * added / luck, 0, 100)), 1)
    return Grade(
        rows.height,
        float(rows["expected"].sum()),
        float(rows["index"].sum()),
        int((rows["added"] > 0).sum()),
        score,
        letter_for(score),
    )


def build(
    picks: pl.DataFrame,
    snaps: pl.DataFrame,
    stats: pl.DataFrame,
    last_complete: int,
    last_season: int,
) -> Model:
    """`picks` needs a group column. Seasons after `last_season` must not be in it."""
    lines = season_lines(snaps, stats, picks)
    scores = {CAREER: career_scores(picks, snaps)}
    expected = {
        CAREER: fit_expected(picks, scores[CAREER], (FIRST_CLASS, last_complete - FULL_SEASONS + 1))
    }
    for window in WINDOWS:
        # Only classes whose whole window has been played set the standard.
        classes = (FIRST_SNAP_CLASS, last_complete - window + 1)
        scores[window] = window_scores(lines, window, classes)
        expected[window] = fit_expected(picks, scores[window], classes)
    return Model(scores, expected, last_complete, last_season)
