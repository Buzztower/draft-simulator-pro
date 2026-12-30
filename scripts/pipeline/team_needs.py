"""A starting guess at team needs, 1 (set) to 5 (urgent), for an admin to correct.

Nothing here is a scouting opinion. For each club and position it asks how good and how
young the players who actually played this season are, then ranks the 32 clubs.
  * Quality: career w_av per season. First and second year players use what their draft
    slot usually produces, because w_av has not caught up with them.
  * Age: quality is marked down after 29, slower for quarterbacks and linemen.
The bottom fifth of the league at a position gets a 5, the top fifth a 1.
"""

import polars as pl

from common import TEAM_CODES, position_group, team_code

# How many players count as starters.
STARTERS = {
    "QB": 1, "RB": 1, "WR": 3, "TE": 1, "OT": 2, "IOL": 3,
    "EDGE": 2, "DT": 2, "LB": 2, "CB": 3, "S": 2,
}  # fmt: skip
UNDRAFTED_QUALITY = 1.5
SLOW_AGING = {"QB", "OT", "IOL"}


def season_quality(pick: int) -> float:
    """Typical w_av per season for a pick, from first overall (about 7) down."""
    return max(1.0, 7.5 - 1.15 * (pick**0.35))


def player_quality(draft: dict | None, season: int) -> float:
    if draft is None:
        return UNDRAFTED_QUALITY
    seasons = season - draft["season"]
    if seasons < 2 or draft["w_av"] is None:
        return season_quality(draft["pick"])
    return draft["w_av"] / seasons


def age_factor(age: float, position: str) -> float:
    yearly = 0.05 if position in SLOW_AGING else 0.12
    start = 32 if position in SLOW_AGING else 28
    return max(0.2, 1 - yearly * max(0.0, age - start))


def estimate_needs(
    snaps: pl.DataFrame, picks: pl.DataFrame, players: pl.DataFrame, season: int
) -> dict[str, dict[str, int]]:
    drafted = {p["pfr_player_id"]: p for p in picks.to_dicts() if p["pfr_player_id"]}
    roster = {p["pfr_id"]: p for p in players.to_dicts() if p["pfr_id"]}
    used = (
        snaps.filter(pl.col("game_type") == "REG")
        .with_columns(
            snaps=pl.col("offense_snaps").fill_null(0) + pl.col("defense_snaps").fill_null(0)
        )
        .group_by("team", "pfr_player_id")
        .agg(pl.col("snaps").sum(), pl.col("position").mode().sort().first())
        .sort("snaps", "pfr_player_id", descending=[True, False])
    )
    strength = {p: dict.fromkeys(sorted(TEAM_CODES), 0.0) for p in STARTERS}
    counted: dict[tuple[str, str], int] = {}
    for row in used.to_dicts():
        team, player = team_code(row["team"]), row["pfr_player_id"]
        profile = roster.get(player, {})
        # Snap counts call most linebackers LB. Player records separate the edge rushers.
        edge = profile.get("ngs_position") == "EDGE"
        position = "EDGE" if edge else position_group(row["position"])
        if position not in STARTERS or counted.get((team, position), 0) >= STARTERS[position]:
            continue
        counted[team, position] = counted.get((team, position), 0) + 1
        born = profile.get("birth_date")
        age = season - int(born[:4]) if born else 27
        strength[position][team] += player_quality(drafted.get(player), season) * age_factor(
            age, position
        )
    needs: dict[str, dict[str, int]] = {team: {} for team in sorted(TEAM_CODES)}
    for position, clubs in strength.items():
        for place, team in enumerate(sorted(clubs, key=lambda t: (clubs[t], t))):
            needs[team][position] = 5 - place * 5 // len(clubs)
    return needs
