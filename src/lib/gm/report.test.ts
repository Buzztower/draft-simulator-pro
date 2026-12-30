import { describe, expect, it } from 'vitest';
import { GRADES } from '@/lib/draft/display';
import { TEAMS } from '@/lib/draft/teams';
import { letterFor } from '@/lib/engine/gradeMock';
import baseline from './baseline.json';
import {
  averageHitRate,
  controlNote,
  draftYears,
  GM_SLUG,
  gmHref,
  percent,
  points,
  rankGms,
  readGmFilter,
  tooEarly,
  type GmReport,
  type GmSummary,
  type Rollup,
} from './report';

const record = (score: number, picks = 40, perPick = score - 75, hitRate = 0.4): Rollup => ({
  picks,
  perPick,
  luck: 10,
  hitRate,
  score,
  grade: letterFor(score),
});
const gm = (name: string, settled: Rollup | null, more: Partial<GmSummary> = {}): GmSummary => ({
  slug: name.toLowerCase().replaceAll(' ', '-'),
  name,
  active: false,
  tenures: [],
  lastComplete: 2025,
  settled,
  all: settled ?? record(70, 25),
  ...more,
});
const PEOPLE = [
  gm('Amy Zed', record(80)),
  gm('Bo Young', record(90, 100, 9, 0.3), { active: true }),
  gm('Cy Xu', record(90, 60, 15, 0.5)),
  gm('Di West', null, { active: true }),
  gm('Ed Voss', record(99, 7)),
];
const names = (search: string) =>
  rankGms(PEOPLE, readGmFilter(new URLSearchParams(search))).map((row) => row.gm.name);

describe('the leaderboard', () => {
  it('starts with finished classes and at least 20 picks, best first', () => {
    expect(names('')).toEqual(['Cy Xu', 'Bo Young', 'Amy Zed']);
  });
  it('filters', () => {
    expect(names('active=1')).toEqual(['Bo Young']);
    expect(names('active=1&recent=1')).toEqual(['Bo Young', 'Di West']);
    expect(names('min=1')[0]).toBe('Ed Voss');
    expect(names('min=100')).toEqual(['Bo Young']);
  });
  it('sorts without changing the places', () => {
    expect(names('sort=picks')).toEqual(['Bo Young', 'Cy Xu', 'Amy Zed']);
    expect(names('sort=value')).toEqual(['Cy Xu', 'Bo Young', 'Amy Zed']);
    expect(names('sort=hits')).toEqual(['Cy Xu', 'Amy Zed', 'Bo Young']);
    expect(names('sort=name')).toEqual(['Cy Xu', 'Bo Young', 'Amy Zed']);
    const byName = rankGms(PEOPLE, readGmFilter(new URLSearchParams('sort=name')));
    expect(byName.map((row) => row.place)).toEqual([1, 1, 3]);
  });
  it('ignores nonsense in the address', () => {
    const plain = readGmFilter(new URLSearchParams());
    expect(readGmFilter(new URLSearchParams('sort=toString&min=3&active=yes'))).toEqual(plain);
  });
  it('writes addresses it can read back', () => {
    for (const search of ['', 'active=1', 'active=1&recent=1&min=50&sort=hits']) {
      const filter = readGmFilter(new URLSearchParams(search));
      expect(gmHref(filter)).toBe(search ? `/gm-grades?${search}` : '/gm-grades');
    }
  });
  it('knows who has no finished class', () => {
    expect(tooEarly(PEOPLE).map((person) => person.name)).toEqual(['Di West']);
  });
  it('weighs the average hit rate by picks', () => {
    expect(averageHitRate([{ record: record(75, 30, 0, 0.5) }, { record: record(75, 10, 0, 0.1) }]))
      .toBeCloseTo(0.4); // prettier-ignore
    expect(averageHitRate([])).toBe(0);
  });
});

it('formats', () => {
  expect([25.6, -3, 0.04, -0.04].map(points)).toEqual(['+25.6', '\u22123.0', '0.0', '0.0']);
  expect(percent(0.378)).toBe('38%');
  const years = [
    { first: 2007, last: 2017 },
    { first: 2008, last: 2008 },
    { first: 2024, last: null },
  ];
  expect(years.map(draftYears)).toEqual(['2007 to 2017', '2008', '2024 on']);
});

it('says when credit is not simple', () => {
  const tenure = (control: string, authority: string) =>
    controlNote({ control, authority } as Parameters<typeof controlNote>[0]);
  expect(tenure('primary', 'title')).toBeNull();
  expect(tenure('shared', 'stated')).toBe('Someone else had final say');
  expect(tenure('coach_gm', 'stated')).toBe('Also the head coach');
  expect(tenure('primary', 'unclear')).toBe('Unclear who made the picks');
});

describe('the bundled report cards', () => {
  const reports = baseline.reports as unknown as GmReport[];

  it('hold only real numbers and known names', () => {
    const teams = new Set<string>(TEAMS.map((team) => team.code));
    const walk = (value: unknown, path: string): void => {
      if (typeof value === 'number') expect(Number.isFinite(value), path).toBe(true);
      else if (value && typeof value === 'object') {
        for (const [key, inner] of Object.entries(value)) walk(inner, `${path}.${key}`);
      }
    };
    for (const report of reports) {
      walk(report, report.slug);
      expect(report.slug).toMatch(GM_SLUG);
      expect(report.classes.length, report.slug).toBeGreaterThan(0);
      for (const { team, sourceUrl, notes } of report.tenures) {
        expect(teams.has(team)).toBe(true);
        expect(sourceUrl).toMatch(/^https:\/\/en\.wikipedia\.org\/wiki\//);
        expect(notes).toBeTruthy();
      }
    }
    expect(new Set(reports.map((report) => report.slug)).size).toBe(reports.length);
  });

  it('grade like the site does, and only call young classes provisional', () => {
    for (const { all, settled, classes, lastComplete } of reports) {
      for (const rollup of [all, ...(settled ? [settled] : []), ...classes]) {
        expect(rollup.grade).toBe(letterFor(rollup.score));
        expect(GRADES).toContain(rollup.grade);
      }
      for (const { season, provisional } of classes) {
        expect(provisional).toBe(lastComplete - season + 1 < 3);
      }
      expect(settled === null).toBe(classes.every((c) => c.provisional));
    }
  });
});
