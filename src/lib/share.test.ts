import { describe, expect, it } from 'vitest';
import type { MockReport, ReportPick } from '@/lib/simulator/report';
import {
  CARD_PICKS,
  mockCard,
  redditTable,
  shareDescription,
  shareTitle,
  signed,
  tradeNet,
  xPostText,
  xPostUrl,
} from './share';

const pick = (overall: number, extra: Partial<ReportPick> = {}): ReportPick => ({
  overall,
  round: 1,
  pickInRound: overall,
  team: 'DET',
  prospectId: `p${overall}`,
  name: `Player ${overall}`,
  position: 'CB',
  school: 'State',
  rank: overall,
  grade: { score: 80, letter: 'B', note: '' },
  ...extra,
});

const report = (extra: Partial<MockReport> = {}): MockReport => ({
  draftYear: 2027,
  teams: ['DET'],
  rounds: 3,
  overall: { score: 91.2, letter: 'A', breakdown: [] },
  teamGrades: [],
  picks: [pick(5), pick(6, { team: 'KC', grade: undefined }), pick(40)],
  trades: [],
  ...extra,
});

const trade: MockReport['trades'][number] = {
  atPick: 1,
  userTeam: 'DET',
  cpuTeam: 'KC',
  userSends: [{ kind: 'current', overall: 1 }],
  cpuSends: [{ kind: 'current', overall: 262 }],
};

describe('mockCard', () => {
  it('shows only the picks the user made', () => {
    const card = mockCard(report());
    expect(card.picks.map((p) => p.overall)).toEqual([5, 40]);
    expect(card).toMatchObject({ name: 'Detroit Lions', code: 'DET', more: 0, net: null });
  });

  it('caps the list and counts the rest', () => {
    const picks = Array.from({ length: CARD_PICKS + 2 }, (_, i) => pick(i + 1));
    const card = mockCard(report({ picks }));
    expect(card.picks).toHaveLength(CARD_PICKS);
    expect(card.more).toBe(2);
  });

  it('has no single code for several teams', () => {
    expect(mockCard(report({ teams: ['DET', 'KC'] }))).toMatchObject({
      code: null,
      name: '2 teams',
    });
  });
});

describe('trade value', () => {
  it('nets every trade on the curve', () => {
    expect(tradeNet(report())).toBeNull();
    expect(tradeNet(report({ trades: [trade] }))).toBe(5 - 1000);
  });
  it('uses a real minus sign', () => {
    expect([signed(3), signed(0), signed(-4)]).toEqual(['+3', '0', '\u22124']);
  });
});

describe('post text', () => {
  it('leads with the grade', () => {
    expect(shareTitle(report())).toBe('Detroit Lions 2027 mock draft, grade A');
    expect(xPostText(report())).toBe(
      'I got an A on my Lions 2027 mock draft. First pick: Player 5, CB.',
    );
    const b = report({ overall: { score: 80, letter: 'B', breakdown: [] } });
    expect(xPostText(b)).toMatch(/^I got a B on/);
  });

  it('still reads right when every pick was traded', () => {
    const none = report({ overall: null, picks: [] });
    expect(xPostText(none)).toBe('I finished my Lions 2027 mock draft.');
    expect(shareTitle(none)).toBe('Detroit Lions 2027 mock draft');
    expect(shareDescription(none)).toContain('every pick was traded');
    expect(redditTable(none, 'https://x.test/mock/a')).not.toContain('|');
  });

  it('puts the text and the link in the X address', () => {
    const url = new URL(xPostUrl(report(), 'https://x.test/mock/a'));
    expect(url.searchParams.get('url')).toBe('https://x.test/mock/a');
    expect(url.searchParams.get('text')).toBe(xPostText(report()));
  });
});

describe('redditTable', () => {
  it('writes one row per pick, with a link back', () => {
    const table = redditTable(report({ trades: [trade] }), 'https://x.test/mock/a');
    const rows = table.split('\n').filter((line) => line.startsWith('|'));
    expect(rows).toEqual([
      '|Pick|Player|Pos|School|Value|Grade|',
      '|:-|:-|:-|:-|:-|:-|',
      '|1.05 (5)|Player 5|CB|State|On board|B|',
      '|1.40 (40)|Player 40|CB|State|On board|B|',
    ]);
    expect(table).toContain('Grade: A (91.2) / Net trade value: \u2212995');
    expect(table).toContain('](https://x.test/mock/a)');
  });

  it('adds a team column for several teams and escapes names', () => {
    const picks = [pick(5, { name: 'A|B *C*' })];
    const table = redditTable(report({ teams: ['DET', 'KC'], picks }), 'https://x.test');
    expect(table).toContain('|1.05 (5)|DET|A\\|B \\*C\\*|');
  });
});
