/**
 * NFL draft order: records, tiebreakers and the slots they produce.
 *
 * scripts/pipeline/draft_order.py is the Python twin and documents the rules. Change both
 * together: a shared fixture makes each test suite fail when they disagree.
 */

export const ROUNDS = 7;
const PLAYOFF_TEAMS_PER_CONFERENCE = 7;
const MIN_COMMON_GAMES = 4;
const UNRESOLVED_TIE =
  'Level on every tiebreaker we can compute. The league settles this by coin toss.';

/** 0 is outside the playoffs, 1 to 4 the round a club lost in, 5 not eliminated. */
export type Tier = 0 | 1 | 2 | 3 | 4 | 5;
const STILL_ALIVE = 5;
const ELIMINATION_TIERS: Partial<Record<GameType, Tier>> = { WC: 1, DIV: 2, CON: 3, SB: 4 };

export type GameType = 'REG' | 'WC' | 'DIV' | 'CON' | 'SB';

export interface LeagueTeam {
  code: string;
  conference: string;
  division: string;
}

export interface LeagueGame {
  gameType: GameType;
  home: string;
  away: string;
  homeScore: number | null;
  awayScore: number | null;
}

export interface TradedPick {
  round: number;
  originalTeam: string;
  toTeam: string;
}

/** A compensatory or resolution pick at the end of rounds 3 to 7. */
export interface ExtraPick {
  round: number;
  positionInRound: number;
  originalTeam: string;
  toTeam: string | null;
}

export interface DraftSlot {
  overallPick: number;
  round: number;
  originalTeam: string;
  currentTeam: string;
  isCompensatory: boolean;
  isProjected: boolean;
  sourceNote: string | null;
}

export interface OrderedTeam {
  code: string;
  tier: Tier;
  winPct: number;
  sos: number;
  note: string | null;
}

/** One played game from one club's side. Two points for a win, one for a tie. */
interface Result {
  opponent: string;
  scored: number;
  allowed: number;
  points: 0 | 1 | 2;
}

type Values = Map<string, number>;
/** One tiebreaker. Higher is better. Null means the step does not apply to the group. */
type Step = (group: string[]) => Values | null;

const sum = <T>(items: readonly T[], of: (item: T) => number) =>
  items.reduce((total, item) => total + of(item), 0);

const pct = (results: readonly Result[]) =>
  results.length > 0 ? sum(results, (r) => r.points) / (2 * results.length) : 0;

const net = (results: readonly Result[]) => sum(results, (r) => r.scored - r.allowed);

const result = (opponent: string, scored: number, allowed: number): Result => ({
  opponent,
  scored,
  allowed,
  points: scored > allowed ? 2 : scored === allowed ? 1 : 0,
});

const groupBy = <T>(items: Iterable<T>, key: (item: T) => string) => [
  ...Map.groupBy(items, key).values(),
];

const winner = (game: LeagueGame) => {
  if (game.homeScore === null || game.awayScore === null) return null;
  return game.homeScore < game.awayScore ? game.away : game.home;
};

export class League {
  private readonly teams: ReadonlyMap<string, LeagueTeam>;
  private readonly results = new Map<string, Result[]>();
  private readonly winPct: Values;
  private readonly sos: Values;
  private readonly sov: Values;
  private readonly unresolved = new Set<string>();
  readonly regularSeasonComplete: boolean;

  constructor(
    teams: readonly LeagueTeam[],
    private readonly games: readonly LeagueGame[],
  ) {
    this.teams = new Map(teams.map((team) => [team.code, team]));
    const opponents = new Map<string, string[]>();
    for (const { code } of teams) {
      this.results.set(code, []);
      opponents.set(code, []);
    }
    const regular = games.filter((game) => game.gameType === 'REG');
    this.regularSeasonComplete = regular.length > 0 && regular.every((g) => winner(g) !== null);
    for (const { home, away, homeScore, awayScore } of regular) {
      opponents.get(home)!.push(away);
      opponents.get(away)!.push(home);
      if (homeScore === null || awayScore === null) continue;
      this.of(home).push(result(away, homeScore, awayScore));
      this.of(away).push(result(home, awayScore, homeScore));
    }
    const codes = [...this.teams.keys()];
    this.winPct = this.table(codes, (c) => pct(this.of(c)));
    // Every scheduled opponent counts, so an unfinished season is projected on all 17.
    this.sos = this.table(codes, (c) => this.combined(opponents.get(c)!));
    this.sov = this.table(codes, (c) =>
      this.combined(
        this.of(c)
          .filter((r) => r.points === 2)
          .map((r) => r.opponent),
      ),
    );
  }

  private of(code: string): Result[] {
    return this.results.get(code)!;
  }

  private table(codes: readonly string[], value: (code: string) => number): Values {
    return new Map(codes.map((code) => [code, value(code)]));
  }

  private combined(clubs: readonly string[]): number {
    return pct(clubs.flatMap((club) => this.of(club)));
  }

  private readonly conference = (code: string) => this.teams.get(code)!.conference;
  private readonly division = (code: string) => {
    const team = this.teams.get(code)!;
    return `${team.conference} ${team.division}`;
  };

  private readonly headToHead: Step = (group) => {
    const rows = group.map((c) => this.of(c).filter((r) => group.includes(r.opponent)));
    if (rows.some((r) => r.length === 0)) return null;
    return new Map(group.map((c, i) => [c, pct(rows[i]!)]));
  };

  /** Three or more clubs from different divisions: only a clean sweep counts. */
  private readonly sweep: Step = (group) => {
    if (group.length === 2) return this.headToHead(group);
    return this.table(group, (c) => {
      const rows = this.of(c).filter((r) => group.includes(r.opponent));
      if (new Set(rows.map((r) => r.opponent)).size < group.length - 1) return 0;
      if (rows.every((r) => r.points === 2)) return 1;
      return rows.every((r) => r.points === 0) ? -1 : 0;
    });
  };

  private record(same: (code: string) => string): Step {
    return (group) =>
      this.table(group, (c) => pct(this.of(c).filter((r) => same(r.opponent) === same(c))));
  }

  private common(group: string[], minimum: number, value: (rows: Result[]) => number) {
    const shared = group
      .map((c) => new Set(this.of(c).map((r) => r.opponent)))
      .reduce((a, b) => a.intersection(b));
    const rows = group.map((c) => this.of(c).filter((r) => shared.has(r.opponent)));
    if (rows.some((r) => r.length < minimum)) return null;
    return new Map(group.map((c, i) => [c, value(rows[i]!)]));
  }

  /** Scoring rank plus points-allowed rank. The lowest sum wins, so it is negated. */
  private pointsRank(scope: (code: string) => string): Step {
    return (group) => {
      const pool = [...this.teams.keys()].filter((c) => scope(c) === scope(group[0]!));
      const scored = this.table(pool, (c) => sum(this.of(c), (r) => r.scored));
      const allowed = this.table(pool, (c) => sum(this.of(c), (r) => r.allowed));
      return this.table(
        group,
        (c) =>
          -(
            pool.filter((o) => scored.get(o)! > scored.get(c)!).length +
            pool.filter((o) => allowed.get(o)! < allowed.get(c)!).length
          ),
      );
    };
  }

  private readonly netAll: Step = (group) => this.table(group, (c) => net(this.of(c)));

  private readonly steps = {
    division: [
      this.headToHead,
      this.record(this.division),
      (group) => this.common(group, 1, pct),
      this.record(this.conference),
      () => this.sov,
      () => this.sos,
      this.pointsRank(this.conference),
      this.pointsRank(() => 'NFL'),
      (group) => this.common(group, 1, net),
      this.netAll,
    ],
    wildCard: [
      this.sweep,
      this.record(this.conference),
      (group) => this.common(group, MIN_COMMON_GAMES, pct),
      () => this.sov,
      () => this.sos,
      this.pointsRank(this.conference),
      this.pointsRank(() => 'NFL'),
      (group) =>
        this.table(group, (c) =>
          net(this.of(c).filter((r) => this.conference(r.opponent) === this.conference(c))),
        ),
      this.netAll,
    ],
    interconference: [
      this.headToHead,
      (group) => this.common(group, MIN_COMMON_GAMES, pct),
      () => this.sov,
      this.pointsRank(() => 'NFL'),
      this.netAll,
    ],
  } satisfies Record<string, Step[]>;

  /** The club that wins the tiebreaker among clubs with equal records. */
  private best(group: string[]): string {
    if (group.length === 1) return group[0]!;
    // Only the top club of each division, then of each conference, goes forward.
    const divisions = groupBy(group, this.division);
    if (divisions.length === 1) return this.run(group, this.steps.division);
    const leaders = divisions.map((part) => this.best(part));
    const conferences = groupBy(leaders, this.conference);
    if (conferences.length === 1) return this.run(leaders, this.steps.wildCard);
    return this.run(
      conferences.map((part) => this.best(part)),
      this.steps.interconference,
    );
  }

  private run(group: string[], steps: readonly Step[]): string {
    for (const step of steps) {
      const values = step(group);
      if (!values) continue;
      const top = Math.max(...group.map((c) => values.get(c)!));
      const leaders = group.filter((c) => values.get(c) === top);
      // Whoever is left starts again from the first step.
      if (leaders.length < group.length) return this.best(leaders);
    }
    for (const code of group) this.unresolved.add(code);
    return group.toSorted()[0]!;
  }

  /** Best first. The full procedure runs again after each club is placed. */
  private rank(group: readonly string[]): string[] {
    const ranked: string[] = [];
    let left = [...group];
    while (left.length > 0) {
      const next = this.best(left);
      ranked.push(next);
      left = left.filter((c) => c !== next);
    }
    return ranked;
  }

  private top(codes: readonly string[]): string {
    const high = Math.max(...codes.map((c) => this.winPct.get(c)!));
    return this.best(codes.filter((c) => this.winPct.get(c) === high));
  }

  /** The seven playoff seeds if the season ended with the games played so far. */
  seeds(conference: string): string[] {
    const codes = [...this.teams.keys()].filter((c) => this.conference(c) === conference);
    const winners = groupBy(codes, this.division).map((group) => this.top(group));
    const seeded: string[] = [];
    for (const pool of [winners, codes.filter((c) => !winners.includes(c))]) {
      let left = pool;
      while (left.length > 0 && seeded.length < PLAYOFF_TEAMS_PER_CONFERENCE) {
        const next = this.top(left);
        seeded.push(next);
        left = left.filter((c) => c !== next);
      }
    }
    return seeded;
  }

  private tiers(): Map<string, Tier> {
    const postseason = this.games.filter((game) => game.gameType !== 'REG');
    const entrants = new Set(postseason.flatMap((game) => [game.home, game.away]));
    const tiers = new Map<string, Tier>([...this.teams.keys()].map((c) => [c, 0]));
    for (const conference of new Set([...this.teams.values()].map((t) => t.conference))) {
      // Real entrants first. Seeding fills in byes, or everyone before the playoffs.
      const field = [
        ...[...entrants].filter((c) => this.conference(c) === conference),
        ...this.seeds(conference).filter((c) => !entrants.has(c)),
      ];
      for (const c of field.slice(0, PLAYOFF_TEAMS_PER_CONFERENCE)) tiers.set(c, STILL_ALIVE);
    }
    for (const game of postseason) {
      const won = winner(game);
      if (won === null) continue;
      tiers.set(won === game.home ? game.away : game.home, ELIMINATION_TIERS[game.gameType]!);
    }
    return tiers;
  }

  firstRound(): OrderedTeam[] {
    const tiers = this.tiers();
    const rows = [...this.teams.keys()].map((code) => ({
      code,
      tier: tiers.get(code)!,
      winPct: this.winPct.get(code)!,
      sos: this.sos.get(code)!,
    }));
    return groupBy(rows, (r) => `${r.tier} ${r.winPct} ${r.sos}`)
      .toSorted(([a], [b]) => a!.tier - b!.tier || a!.winPct - b!.winPct || a!.sos - b!.sos)
      .flatMap((group) => {
        this.unresolved.clear();
        const ranked = this.rank(group.map((r) => r.code)).toReversed();
        return ranked.map((code) => ({
          ...group[0]!,
          code,
          note: this.unresolved.has(code) ? UNRESOLVED_TIE : null,
        }));
      });
  }
}

/** Clubs that share a record and a playoff result rotate one place each round. */
export function roundOrder(firstRound: readonly OrderedTeam[], round: number): OrderedTeam[] {
  return groupBy(firstRound, (team) => `${team.tier} ${team.winPct}`).flatMap((group) => {
    const shift = (round - 1) % group.length;
    return [...group.slice(shift), ...group.slice(0, shift)];
  });
}

export interface DraftOrderInput {
  teams: readonly LeagueTeam[];
  games: readonly LeagueGame[];
  trades?: readonly TradedPick[];
  extras?: readonly ExtraPick[];
}

/** Every slot in the draft, in pick order. */
export function buildDraftOrder({
  teams,
  games,
  trades = [],
  extras = [],
}: DraftOrderInput): DraftSlot[] {
  const league = new League(teams, games);
  const firstRound = league.firstRound();
  const championKnown = games.some((g) => g.gameType === 'SB' && winner(g) !== null);
  const owners = new Map(trades.map((t) => [`${t.round} ${t.originalTeam}`, t.toTeam]));
  const slots: Omit<DraftSlot, 'overallPick'>[] = [];

  for (let round = 1; round <= ROUNDS; round++) {
    for (const team of roundOrder(firstRound, round)) {
      const currentTeam = owners.get(`${round} ${team.code}`) ?? team.code;
      const settled = league.regularSeasonComplete && (team.tier < STILL_ALIVE || championKnown);
      const notes = [currentTeam === team.code ? null : `From ${team.code}`, team.note];
      slots.push({
        round,
        originalTeam: team.code,
        currentTeam,
        isCompensatory: false,
        // Extra picks end rounds 3 to 7, so later numbers move until they are in.
        isProjected: !settled || (round > 3 && extras.length === 0),
        sourceNote: notes.filter((note) => note !== null).join('. ') || null,
      });
    }
    const added = extras
      .filter((extra) => extra.round === round)
      .toSorted((a, b) => a.positionInRound - b.positionInRound);
    for (const { originalTeam, toTeam } of added) {
      const currentTeam = toTeam ?? originalTeam;
      slots.push({
        round,
        originalTeam,
        currentTeam,
        isCompensatory: true,
        isProjected: false,
        sourceNote: currentTeam === originalTeam ? null : `From ${originalTeam}`,
      });
    }
  }
  return slots.map((slot, index) => ({ overallPick: index + 1, ...slot }));
}
