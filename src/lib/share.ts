/** What a finished mock says when it leaves the site: share cards, posts and link previews. */
import { valueDelta } from '@/lib/draft/display';
import { getTeam, type TeamCode } from '@/lib/draft/teams';
import { sideValue, type MockReport, type ReportPick } from '@/lib/simulator/report';
import { SITE_DOMAIN } from './site';

/** The picks the user made, first to last. */
export const userPicks = (report: MockReport): ReportPick[] =>
  report.picks.filter((pick) => pick.grade);

/** Curve points gained over every trade, or null when there were none. */
export function tradeNet({ trades }: MockReport): number | null {
  if (trades.length === 0) return null;
  return trades.reduce(
    (sum, trade) => sum + sideValue(trade.cpuSends) - sideValue(trade.userSends),
    0,
  );
}

/** 12 -> "+12", -8 -> "−8", with a real minus sign. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${Math.abs(n)}` : String(n));

export function reportName({ teams }: Pick<MockReport, 'teams'>): string {
  if (teams.length === 1) {
    const { city, name } = getTeam(teams[0]!);
    return `${city} ${name}`;
  }
  return teams.length === 32 ? 'All 32 teams' : `${teams.length} teams`;
}

export interface MockCardModel {
  name: string;
  /** Null when the user ran more than one team. */
  code: TeamCode | null;
  teams: TeamCode[];
  title: string;
  overall: MockReport['overall'];
  picks: ReportPick[];
  /** Picks that did not fit on the card. */
  more: number;
  net: number | null;
}

export const CARD_PICKS = 7;

export function mockCard(report: MockReport): MockCardModel {
  const picks = userPicks(report);
  return {
    name: reportName(report),
    code: report.teams.length === 1 ? report.teams[0]! : null,
    teams: report.teams,
    title: `${report.draftYear} Mock Draft`,
    overall: report.overall,
    picks: picks.slice(0, CARD_PICKS),
    more: Math.max(0, picks.length - CARD_PICKS),
    net: tradeNet(report),
  };
}

export function shareTitle(report: MockReport): string {
  const grade = report.overall ? `, grade ${report.overall.letter}` : '';
  return `${reportName(report)} ${report.draftYear} mock draft${grade}`;
}

/** One or two sentences for link previews. */
export function shareDescription(report: MockReport): string {
  const picks = userPicks(report);
  if (picks.length === 0) return `A ${report.draftYear} mock draft where every pick was traded.`;
  const named = picks.slice(0, 3).map((p) => `${p.name} (${p.position}) at ${p.overall}`);
  const rest = picks.length - named.length;
  return `${named.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}. Graded on board value, need, position and trades.`;
}

/** The post itself. X adds the link after it. */
export function xPostText(report: MockReport): string {
  const [first] = userPicks(report);
  const who = report.teams.length === 1 ? `my ${getTeam(report.teams[0]!).name}` : 'my';
  const got = report.overall ? `I got ${/^[AF]/.test(report.overall.letter) ? 'an' : 'a'} ` : '';
  const opening = report.overall
    ? `${got}${report.overall.letter} on ${who} ${report.draftYear} mock draft.`
    : `I finished ${who} ${report.draftYear} mock draft.`;
  return first ? `${opening} First pick: ${first.name}, ${first.position}.` : opening;
}

export function xPostUrl(report: MockReport, url: string): string {
  return `https://x.com/intent/post?${new URLSearchParams({ text: xPostText(report), url })}`;
}

/** Names come from our board, but a stray pipe or bracket would still break the table. */
const cell = (text: string) => text.replace(/[\\|[\]*_~`<>^]/g, '\\$&').replace(/\s+/g, ' ');

export function redditTable(report: MockReport, url: string): string {
  const many = report.teams.length > 1;
  const header = ['Pick', ...(many ? ['Team'] : []), 'Player', 'Pos', 'School', 'Value', 'Grade'];
  const rows = userPicks(report).map((pick) => [
    `${pick.round}.${String(pick.pickInRound).padStart(2, '0')} (${pick.overall})`,
    ...(many ? [pick.team] : []),
    cell(pick.name),
    pick.position,
    cell(pick.school),
    valueDelta(pick.overall, pick.rank).label,
    pick.grade!.letter,
  ]);
  const line = (cells: string[]) => `|${cells.join('|')}|`;
  const net = tradeNet(report);
  const summary = [
    report.overall && `Grade: ${report.overall.letter} (${report.overall.score.toFixed(1)})`,
    net !== null && `Net trade value: ${signed(net)}`,
  ].filter(Boolean);
  return [
    `**${reportName(report)} ${report.draftYear} mock draft**`,
    ...(summary.length > 0 ? [summary.join(' / ')] : []),
    ...(rows.length > 0
      ? [[line(header), line(header.map(() => ':-')), ...rows.map(line)].join('\n')]
      : []),
    `[Full mock on ${SITE_DOMAIN}](${url})`,
  ].join('\n\n');
}
