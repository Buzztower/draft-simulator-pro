import { describe, expect, it } from 'vitest';
import type { SimProspect } from '@/lib/simulator/types';
import { boardHref, filterBoard, readBoardFilter, statLine } from './board';

const player = (name: string, position: SimProspect['position'], school: string): SimProspect => ({
  id: name,
  rank: 1,
  positionRank: 1,
  name,
  position,
  school,
});
const board = [player('Ann Lee', 'QB', 'Ohio State'), player('Bo Diaz', 'CB', 'Iowa')];
const read = (query: string) => readBoardFilter(new URLSearchParams(query));

describe('filter', () => {
  it('reads the address and ignores what it does not know', () => {
    expect(read('pos=cb&q= iowa ')).toEqual({ position: 'CB', search: 'iowa' });
    expect(read('pos=<b>')).toEqual({ position: null, search: '' });
    expect(read(`q=${'a'.repeat(200)}`).search).toHaveLength(60);
  });
  it('matches every word in any field', () => {
    expect(filterBoard(board, read('q=lee ohio')).map((p) => p.name)).toEqual(['Ann Lee']);
    expect(filterBoard(board, read('pos=CB')).map((p) => p.name)).toEqual(['Bo Diaz']);
    expect(filterBoard(board, read('pos=CB&q=ohio'))).toEqual([]);
  });
  it('builds links that keep the search', () => {
    expect(boardHref('QB', 'a&b')).toBe('/big-board?pos=QB&q=a%26b');
    expect(boardHref(null, '')).toBe('/big-board');
  });
});

describe('statLine', () => {
  it('uses the latest season and the stats that fit the position', () => {
    const stats = {
      '2025': { receiving: { YDS: 100 } },
      '2026': { receiving: { YDS: 812, TD: 9 }, rushing: { YDS: 20 } },
    };
    expect(statLine({ position: 'WR', stats })).toBe('812 yds, 9 TD in 2026');
    expect(statLine({ position: 'CB', stats })).toBe('');
    expect(statLine({ position: 'WR' })).toBe('');
  });
});
