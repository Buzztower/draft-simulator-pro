import type { Grade, Position } from '@/lib/draft/display';
import type { TeamCode } from '@/lib/draft/teams';
import { DRAFT_YEAR } from '@/lib/draft/year';
import { assetValue } from '@/lib/engine/cpuTrade';
import { combineGrades, gradeMock, type GradeRow, type PickGrade } from '@/lib/engine/gradeMock';
import type { CompletedTrade, DraftAsset, DraftConfig, DraftState } from '@/lib/engine/mockDraft';
import type { SimProspect } from './types';

/** Player details are copied in, so an old mock still reads right after the board changes. */
export interface ReportPick {
  overall: number;
  round: number;
  pickInRound: number;
  team: TeamCode;
  prospectId: string;
  name: string;
  position: Position;
  school: string;
  rank: number;
  /** Only on the user's picks. */
  grade?: PickGrade;
}

export interface MockReport {
  draftYear: number;
  teams: TeamCode[];
  rounds: number;
  /** Null when the user traded away every pick. */
  overall: { score: number; letter: Grade; breakdown: GradeRow[] } | null;
  teamGrades: { team: TeamCode; score: number; letter: Grade }[];
  picks: ReportPick[];
  trades: CompletedTrade[];
}

export const sideValue = (assets: readonly DraftAsset[]) =>
  Math.round(assets.reduce((total, asset) => total + assetValue(asset), 0));

const ordinal = (n: number) => `${n}${['th', 'st', 'nd', 'rd'][n] ?? 'th'}`;

/** "Pick 38", or "2028 1st from KC" for a future pick that started with another team. */
export function assetLabel(asset: DraftAsset, owner?: TeamCode): string {
  if (asset.kind === 'current') return `Pick ${asset.overall}`;
  const from = asset.originalTeam === owner ? '' : ` from ${asset.originalTeam}`;
  return `${DRAFT_YEAR + asset.yearsAway} ${ordinal(asset.round)}${from}`;
}

export function buildReport(
  config: DraftConfig<SimProspect>,
  state: DraftState,
  rounds: number,
): MockReport {
  const byId = new Map(config.prospects.map((prospect) => [prospect.id, prospect]));
  const picks = state.picks.map((pick): ReportPick => {
    const { name, position, school, rank } = byId.get(pick.prospectId)!;
    return { ...pick, name, position, school, rank };
  });
  const graded = config.userTeams.flatMap((team) => {
    const own = picks.filter((pick) => pick.team === team);
    // In a draft room the team can be on either end of a trade between two people.
    const sides = state.trades.flatMap(({ userTeam, cpuTeam, userSends, cpuSends }) => [
      ...(userTeam === team ? [{ sent: userSends, got: cpuSends }] : []),
      ...(cpuTeam === team ? [{ sent: cpuSends, got: userSends }] : []),
    ]);
    const grade = gradeMock({
      picks: own,
      needs: config.needs[team],
      sent: sides.reduce((sum, side) => sum + sideValue(side.sent), 0),
      got: sides.reduce((sum, side) => sum + sideValue(side.got), 0),
    });
    if (!grade) return [];
    own.forEach((pick, index) => (pick.grade = grade.picks[index]));
    return [{ team, grade, picks: own }];
  });
  return {
    draftYear: DRAFT_YEAR,
    teams: [...config.userTeams],
    rounds,
    overall: combineGrades(graded),
    teamGrades: graded.map(({ team, grade }) => ({
      team,
      score: grade.score,
      letter: grade.letter,
    })),
    picks,
    trades: [...state.trades],
  };
}
