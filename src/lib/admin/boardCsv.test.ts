import { describe, expect, it } from 'vitest';
import { MAX_ROWS, parseBoardCsv, parseCsv } from './boardCsv';

const read = (text: string) => {
  const result = parseBoardCsv(text);
  return result.ok ? result.prospects : result.errors;
};

describe('parseCsv', () => {
  it('handles quotes, commas, line breaks, blank lines and Windows files', () => {
    const rows = parseCsv('\uFEFFa,b\r\n"x, ""y""","two\nlines"\r\n\r\nlast,row');
    expect(rows).toEqual([
      { line: 1, cells: ['a', 'b'] },
      { line: 2, cells: ['x, "y"', 'two\nlines'] },
      { line: 5, cells: ['last', 'row'] },
    ]);
  });
});

describe('parseBoardCsv', () => {
  it('reads every column', () => {
    expect(
      read(
        'Rank,Name,Position,School,Class,Height,Weight,Forty,Blurb\n' +
          `3,Test Player,de,Test State,JR,"6'4""",255,4.61,"Quick, long arms"`,
      ),
    ).toEqual([
      {
        full_name: 'Test Player',
        position: 'EDGE',
        school: 'Test State',
        class_year: 'JR',
        big_board_rank: 3,
        height_in: 76,
        weight_lb: 255,
        forty_yd: 4.61,
        scouting_blurb: 'Quick, long arms',
      },
    ]);
  });

  it('ranks by file order when there is no rank, and accepts heights as 6-2 or inches', () => {
    expect(read('name,position,school,height\nA,QB,X,6-2\nB,C,Y,75\nC,S,Z,')).toMatchObject([
      { big_board_rank: 1, height_in: 74, weight_lb: null },
      { big_board_rank: 2, height_in: 75, position: 'IOL' },
      { big_board_rank: 3, height_in: null },
    ]);
  });

  it('reports every problem with its line', () => {
    expect(
      read('rank,name,position,school,weight\n1.5,A,QB,X,\n2,B,XX,Y,900\n3,A,QB,X,\n3,,QB,X,'),
    ).toEqual([
      'Line 2: rank should be a whole number',
      'Line 3: position "XX" is not one we use',
      'Line 3: weight "900" should be between 140 and 420',
      'Line 4: A is already on line 2',
      'Line 5: name is missing or too long',
      'Line 5: rank 3 is already on line 4',
    ]);
  });

  it('wants a rank on every row or on none', () => {
    expect(read('rank,name,position,school\n1,A,QB,X\n,B,QB,X')).toEqual([
      'Line 3: rank is missing',
    ]);
  });

  it('rejects files it cannot use', () => {
    expect(read('')).toEqual(['The first line needs these columns: name, position, school']);
    expect(read('name,position,school')).toEqual(['There are no prospects under the header']);
    const many = Array.from({ length: MAX_ROWS + 1 }, (_, i) => `P${i},QB,X`).join('\n');
    expect(read(`name,position,school\n${many}`)).toEqual([
      `Import at most ${MAX_ROWS} prospects at a time`,
    ]);
  });
});
