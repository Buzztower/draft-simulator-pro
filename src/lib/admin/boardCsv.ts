import { POSITIONS, type Position } from '@/lib/draft/display';

/** One row for the import_prospects database function. */
export interface ImportedProspect {
  full_name: string;
  position: Position;
  school: string;
  class_year: string | null;
  big_board_rank: number;
  height_in: number | null;
  weight_lb: number | null;
  forty_yd: number | null;
  scouting_blurb: string | null;
}

export const MAX_ROWS = 600;
export const CSV_COLUMNS = [
  'rank',
  'name',
  'position',
  'school',
  'class',
  'height',
  'weight',
  'forty',
  'blurb',
] as const;
const REQUIRED = ['name', 'position', 'school'] as const;

const POSITION_ALIASES: Record<string, Position> = {
  HB: 'RB',
  FB: 'RB',
  T: 'OT',
  G: 'IOL',
  OG: 'IOL',
  C: 'IOL',
  OC: 'IOL',
  DE: 'EDGE',
  OLB: 'EDGE',
  DL: 'DT',
  NT: 'DT',
  ILB: 'LB',
  FS: 'S',
  SS: 'S',
};

/** Splits CSV text into rows of cells. Handles quotes, commas and line breaks inside them. */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  const endRow = () => {
    cells.push(cell.trim());
    if (cells.some(Boolean)) rows.push({ line: rowLine, cells });
    cells = [];
    cell = '';
  };
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!;
    if (char === '\n') line++;
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') cell += source[++i]!;
      else quoted = false;
    } else if (char === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (char === ',') {
      cells.push(cell.trim());
      cell = '';
    } else if (char === '\n') {
      endRow();
      rowLine = line;
    } else cell += char;
  }
  endRow();
  return rows;
}

function parseHeight(raw: string): number | null {
  const feet = /^(\d)\s*['-]\s*(\d{1,2}(?:\.\d+)?)"?$/.exec(raw);
  return feet ? Number(feet[1]) * 12 + Number(feet[2]) : Number(raw);
}

export type CsvResult =
  { ok: true; prospects: ImportedProspect[] } | { ok: false; errors: string[] };

/** Reads a big board. Nothing is imported unless every row is good. */
export function parseBoardCsv(text: string): CsvResult {
  const [header, ...rows] = parseCsv(text);
  const columns = header?.cells.map((name) => name.toLowerCase()) ?? [];
  const missing = REQUIRED.filter((name) => !columns.includes(name));
  if (missing.length > 0) {
    return { ok: false, errors: [`The first line needs these columns: ${missing.join(', ')}`] };
  }
  if (rows.length === 0) return { ok: false, errors: ['There are no prospects under the header'] };
  if (rows.length > MAX_ROWS) {
    return { ok: false, errors: [`Import at most ${MAX_ROWS} prospects at a time`] };
  }

  const errors: string[] = [];
  const seen = new Map<string, number>();
  const ranks = new Map<number, number>();
  const prospects = rows.map(({ line, cells }, index): ImportedProspect => {
    const value = (name: (typeof CSV_COLUMNS)[number]) => cells[columns.indexOf(name)] ?? '';
    const fail = (message: string) => errors.push(`Line ${line}: ${message}`);
    const number = (name: 'rank' | 'height' | 'weight' | 'forty', min: number, max: number) => {
      const raw = value(name);
      if (!raw) return null;
      const parsed = name === 'height' ? parseHeight(raw) : Number(raw);
      if (parsed !== null && parsed >= min && parsed <= max) return parsed;
      fail(`${name} "${raw}" should be between ${min} and ${max}`);
      return null;
    };

    const name = value('name');
    const school = value('school');
    if (!name || name.length > 80) fail('name is missing or too long');
    if (!school || school.length > 80) fail('school is missing or too long');
    if (value('blurb').length > 1000) fail('blurb is over 1,000 characters');
    if (value('class').length > 20) fail('class is over 20 characters');

    const rawPosition = value('position').toUpperCase();
    const position = POSITION_ALIASES[rawPosition] ?? (rawPosition as Position);
    if (!POSITIONS.includes(position)) fail(`position "${rawPosition}" is not one we use`);

    const key = `${name}|${school}`;
    if (seen.has(key)) fail(`${name} is already on line ${seen.get(key)}`);
    seen.set(key, line);

    const rank = number('rank', 1, 1000);
    if (columns.includes('rank') && !value('rank')) fail('rank is missing');
    if (rank !== null) {
      if (!Number.isInteger(rank)) fail('rank should be a whole number');
      if (ranks.has(rank)) fail(`rank ${rank} is already on line ${ranks.get(rank)}`);
      ranks.set(rank, line);
    }
    return {
      full_name: name,
      position,
      school,
      class_year: value('class') || null,
      // Without a rank column, the order of the file is the ranking.
      big_board_rank: rank ?? index + 1,
      height_in: number('height', 60, 90),
      weight_lb: Math.round(number('weight', 140, 420) ?? 0) || null,
      forty_yd: number('forty', 4, 7),
      scouting_blurb: value('blurb') || null,
    };
  });
  return errors.length > 0 ? { ok: false, errors } : { ok: true, prospects };
}
