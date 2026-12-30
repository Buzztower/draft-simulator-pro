"""NFL draft order: records, tiebreakers and the slots they produce. Pure, no I/O.

src/lib/engine/draftOrder.ts is the TypeScript twin. Change both together: a shared
fixture makes each test suite fail when they disagree.

Rules
  1. Clubs outside the playoffs pick first, then playoff clubs by the round they lost in.
  2. Inside each group the worse record picks first, then the easier schedule.
  3. Clubs still level use the division tiebreaker, the wild card tiebreaker, or across
     conferences a shorter list. The club that wins the tiebreaker picks later.
  4. After round 1, clubs level on record inside a group rotate one place each round.

Two steps cannot be computed from scores: net touchdowns and the coin toss. Clubs still
level after net points are put in code order and the slot says so.
"""

from collections.abc import Callable, Iterable
from dataclasses import dataclass, field

ROUNDS = 7
ELIMINATION_TIERS = {"WC": 1, "DIV": 2, "CON": 3, "SB": 4}
STILL_ALIVE = 5
PLAYOFF_TEAMS_PER_CONFERENCE = 7
MIN_COMMON_GAMES = 4
UNRESOLVED_TIE = "Level on every tiebreaker we can compute. The league settles this by coin toss."


@dataclass(frozen=True)
class Team:
    code: str
    conference: str
    division: str


@dataclass(frozen=True)
class Game:
    game_type: str
    home: str
    away: str
    home_score: int | None
    away_score: int | None

    @property
    def played(self) -> bool:
        return self.home_score is not None and self.away_score is not None


@dataclass(frozen=True)
class TradedPick:
    round: int
    original_team: str
    to_team: str


@dataclass(frozen=True)
class ExtraPick:
    round: int
    position_in_round: int
    original_team: str
    to_team: str | None = None


@dataclass
class Result:
    """One played game from one club's side."""

    opponent: str
    scored: int
    allowed: int

    @property
    def points(self) -> int:
        """Two for a win, one for a tie, so percentages stay whole-number ratios."""
        return 2 if self.scored > self.allowed else 1 if self.scored == self.allowed else 0


@dataclass
class OrderedTeam:
    code: str
    tier: int
    win_pct: float
    sos: float
    note: str | None = None


def pct(results: Iterable[Result]) -> float:
    rows = list(results)
    return sum(r.points for r in rows) / (2 * len(rows)) if rows else 0.0


def net(results: Iterable[Result]) -> int:
    return sum(r.scored - r.allowed for r in results)


Values = dict[str, float] | None
Step = Callable[[list[str]], Values]


@dataclass
class League:
    teams: list[Team]
    games: list[Game]
    unresolved: set[str] = field(default_factory=set)

    def __post_init__(self) -> None:
        self.by_code = {t.code: t for t in self.teams}
        self.results: dict[str, list[Result]] = {t.code: [] for t in self.teams}
        self.opponents: dict[str, list[str]] = {t.code: [] for t in self.teams}
        self.regular = [g for g in self.games if g.game_type == "REG"]
        self.regular_complete = bool(self.regular) and all(g.played for g in self.regular)
        for g in self.regular:
            self.opponents[g.home].append(g.away)
            self.opponents[g.away].append(g.home)
            if g.home_score is not None and g.away_score is not None:
                self.results[g.home].append(Result(g.away, g.home_score, g.away_score))
                self.results[g.away].append(Result(g.home, g.away_score, g.home_score))
        self.win_pct = {code: pct(rows) for code, rows in self.results.items()}
        # Every scheduled opponent counts, so an unfinished season is projected on all 17.
        self.sos = {code: self._combined(opps) for code, opps in self.opponents.items()}
        self.sov = {
            code: self._combined([r.opponent for r in rows if r.points == 2])
            for code, rows in self.results.items()
        }

    def _combined(self, clubs: list[str]) -> float:
        return pct(r for club in clubs for r in self.results[club])

    def _division(self, code: str) -> tuple[str, str]:
        team = self.by_code[code]
        return (team.conference, team.division)

    # -- Tiebreaker steps. Higher is better. None means the step does not apply. ----------

    def _head_to_head(self, group: list[str]) -> Values:
        rows = {c: [r for r in self.results[c] if r.opponent in group] for c in group}
        return {c: pct(r) for c, r in rows.items()} if all(rows.values()) else None

    def _sweep(self, group: list[str]) -> Values:
        """Three or more clubs from different divisions: only a clean sweep counts."""
        if len(group) == 2:
            return self._head_to_head(group)
        values = {}
        for c in group:
            rows = [r for r in self.results[c] if r.opponent in group]
            met_all = {r.opponent for r in rows} == set(group) - {c}
            won = met_all and all(r.points == 2 for r in rows)
            lost = met_all and all(r.points == 0 for r in rows)
            values[c] = 1.0 if won else -1.0 if lost else 0.0
        return values

    def _record(self, same: Callable[[str], object]) -> Step:
        return lambda group: {
            c: pct(r for r in self.results[c] if same(r.opponent) == same(c)) for c in group
        }

    def _common(self, group: list[str], minimum: int) -> dict[str, list[Result]] | None:
        shared = set.intersection(*({r.opponent for r in self.results[c]} for c in group))
        rows = {c: [r for r in self.results[c] if r.opponent in shared] for c in group}
        return rows if all(len(r) >= minimum for r in rows.values()) else None

    def _common_record(self, minimum: int) -> Step:
        def step(group: list[str]) -> Values:
            rows = self._common(group, minimum)
            return rows and {c: pct(r) for c, r in rows.items()}

        return step

    def _common_net(self, group: list[str]) -> Values:
        rows = self._common(group, 1)
        return rows and {c: float(net(r)) for c, r in rows.items()}

    def _points_rank(self, whole_league: bool) -> Step:
        """Scoring rank plus points-allowed rank. The lowest sum wins, so it is negated."""

        def step(group: list[str]) -> Values:
            conference = self.by_code[group[0]].conference
            pool = [t.code for t in self.teams if whole_league or t.conference == conference]
            scored = {c: sum(r.scored for r in self.results[c]) for c in pool}
            allowed = {c: sum(r.allowed for r in self.results[c]) for c in pool}
            return {
                c: -float(
                    sum(scored[o] > scored[c] for o in pool)
                    + sum(allowed[o] < allowed[c] for o in pool)
                )
                for c in group
            }

        return step

    def _lookup(self, table: dict[str, float]) -> Step:
        return lambda group: {c: table[c] for c in group}

    def _conference(self, code: str) -> str:
        return self.by_code[code].conference

    def _net_all(self, group: list[str]) -> Values:
        return {c: float(net(self.results[c])) for c in group}

    def _net_conference(self, group: list[str]) -> Values:
        return {
            c: float(
                net(
                    r
                    for r in self.results[c]
                    if self._conference(r.opponent) == self._conference(c)
                )
            )
            for c in group
        }

    def _division_steps(self) -> list[Step]:
        return [
            self._head_to_head,
            self._record(self._division),
            self._common_record(1),
            self._record(self._conference),
            self._lookup(self.sov),
            self._lookup(self.sos),
            self._points_rank(whole_league=False),
            self._points_rank(whole_league=True),
            self._common_net,
            self._net_all,
        ]

    def _wild_card_steps(self) -> list[Step]:
        return [
            self._sweep,
            self._record(self._conference),
            self._common_record(MIN_COMMON_GAMES),
            self._lookup(self.sov),
            self._lookup(self.sos),
            self._points_rank(whole_league=False),
            self._points_rank(whole_league=True),
            self._net_conference,
            self._net_all,
        ]

    def _interconference_steps(self) -> list[Step]:
        return [
            self._head_to_head,
            self._common_record(MIN_COMMON_GAMES),
            self._lookup(self.sov),
            self._points_rank(whole_league=True),
            self._net_all,
        ]

    def best(self, group: list[str]) -> str:
        """The club that wins the tiebreaker among clubs with equal records."""
        if len(group) == 1:
            return group[0]
        for key, steps in (
            (self._division, self._division_steps),
            (self._conference, self._wild_card_steps),
            (lambda _: None, self._interconference_steps),
        ):
            parts: dict[object, list[str]] = {}
            for code in group:
                parts.setdefault(key(code), []).append(code)
            if len(parts) == 1:
                return self._run(group, steps())
            # Only the top club of each division, then each conference, goes forward.
            group = [self.best(part) for part in parts.values()]
        raise AssertionError("unreachable")

    def _run(self, group: list[str], steps: list[Step]) -> str:
        for step in steps:
            values = step(group)
            if values is None:
                continue
            top = max(values.values())
            leaders = [c for c in group if values[c] == top]
            if len(leaders) < len(group):
                # Whoever is left starts again from the first step.
                return self.best(leaders)
        self.unresolved.update(group)
        return min(group)

    def rank(self, group: list[str]) -> list[str]:
        """Best first. The full procedure runs again after each club is placed."""
        left, ranked = list(group), []
        while left:
            ranked.append(self.best(left))
            left.remove(ranked[-1])
        return ranked

    def _top(self, codes: list[str]) -> str:
        high = max(self.win_pct[c] for c in codes)
        return self.best([c for c in codes if self.win_pct[c] == high])

    # -- Playoffs -------------------------------------------------------------------------

    def seeds(self, conference: str) -> list[str]:
        codes = [t.code for t in self.teams if t.conference == conference]
        divisions: dict[object, list[str]] = {}
        for c in codes:
            divisions.setdefault(self._division(c), []).append(c)
        winners = [self._top(group) for group in divisions.values()]
        rest = [c for c in codes if c not in winners]
        seeded = []
        for pool in (winners, rest):
            pool = list(pool)
            while pool and len(seeded) < PLAYOFF_TEAMS_PER_CONFERENCE:
                seeded.append(self._top(pool))
                pool.remove(seeded[-1])
        return seeded

    def tiers(self) -> dict[str, int]:
        """0 outside the playoffs, 1 to 4 by the round lost, 5 for clubs not eliminated."""
        postseason = [g for g in self.games if g.game_type in ELIMINATION_TIERS]
        entrants = {c for g in postseason for c in (g.home, g.away)}
        tiers = dict.fromkeys(self.by_code, 0)
        for conference in sorted({t.conference for t in self.teams}):
            field_ = [c for c in entrants if self._conference(c) == conference]
            # Real entrants first. Seeding fills in byes, or everyone before the playoffs.
            field_ += [c for c in self.seeds(conference) if c not in entrants]
            for c in field_[:PLAYOFF_TEAMS_PER_CONFERENCE]:
                tiers[c] = STILL_ALIVE
        for g in postseason:
            if g.home_score is not None and g.away_score is not None:
                loser = g.home if g.home_score < g.away_score else g.away
                tiers[loser] = ELIMINATION_TIERS[g.game_type]
        return tiers

    def first_round(self) -> list[OrderedTeam]:
        tiers = self.tiers()
        groups: dict[tuple[int, float, float], list[str]] = {}
        for t in self.teams:
            key = (tiers[t.code], self.win_pct[t.code], self.sos[t.code])
            groups.setdefault(key, []).append(t.code)
        order = []
        for (tier, win_pct, sos), group in sorted(groups.items()):
            self.unresolved.clear()
            ranked = self.rank(group)[::-1]
            order += [
                OrderedTeam(c, tier, win_pct, sos, UNRESOLVED_TIE if c in self.unresolved else None)
                for c in ranked
            ]
        return order


def round_order(first_round: list[OrderedTeam], round_: int) -> list[OrderedTeam]:
    """Rotates clubs that share a record and a playoff result."""
    order: list[OrderedTeam] = []
    start = 0
    for i in range(1, len(first_round) + 1):
        head = first_round[start]
        if i < len(first_round) and (first_round[i].tier, first_round[i].win_pct) == (
            head.tier,
            head.win_pct,
        ):
            continue
        group = first_round[start:i]
        shift = (round_ - 1) % len(group)
        order += group[shift:] + group[:shift]
        start = i
    return order


def build_draft_order(
    teams: list[Team],
    games: list[Game],
    trades: list[TradedPick] = (),
    extras: list[ExtraPick] = (),
) -> list[dict]:
    """Every slot in the draft, ready for draft_order_slots."""
    league = League(teams, games)
    first = league.first_round()
    champion_known = any(g.game_type == "SB" and g.played for g in games)
    owners = {(t.round, t.original_team): t.to_team for t in trades}
    slots: list[dict] = []
    for round_ in range(1, ROUNDS + 1):
        for team in round_order(first, round_):
            owner = owners.get((round_, team.code), team.code)
            settled = league.regular_complete and (team.tier < STILL_ALIVE or champion_known)
            notes = [f"From {team.code}" if owner != team.code else None, team.note]
            slots.append(
                {
                    "round": round_,
                    "original_team": team.code,
                    "current_team": owner,
                    "is_compensatory": False,
                    # Extra picks end rounds 3 to 7, so later numbers move until they are in.
                    "is_projected": not settled or (round_ > 3 and not extras),
                    "source_note": ". ".join(n for n in notes if n) or None,
                }
            )
        for extra in sorted(
            (e for e in extras if e.round == round_), key=lambda e: e.position_in_round
        ):
            owner = extra.to_team or extra.original_team
            slots.append(
                {
                    "round": round_,
                    "original_team": extra.original_team,
                    "current_team": owner,
                    "is_compensatory": True,
                    "is_projected": False,
                    "source_note": None
                    if owner == extra.original_team
                    else f"From {extra.original_team}",
                }
            )
    return [{"overall_pick": i, **slot} for i, slot in enumerate(slots, 1)]
