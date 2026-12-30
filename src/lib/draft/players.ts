/**
 * Matching one player across lists that spell names and schools differently. name_key and
 * school_key in scripts/pipeline/common.py follow the same rules.
 */

const SCHOOL_ALIASES: Record<string, string> = {
  miamifl: 'miami',
  olemiss: 'mississippi',
  southerncalifornia: 'usc',
  centralflorida: 'ucf',
  pitt: 'pittsburgh',
  louisianastate: 'lsu',
};

/** Lower case, with accents dropped. */
export const fold = (text: string) =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

const nameWords = (name: string) =>
  fold(name)
    .replaceAll('-', ' ')
    .replace(/[^a-z ]/g, '')
    .replace(/\s+(jr|sr|ii|iii|iv|v)$/, '')
    .split(/\s+/);

/** "Marvin Harrison Jr." and "marvin harrison" compare equal. */
export const nameKey = (name: string) => nameWords(name).join('');

/** "Ohio St." and "Ohio State" compare equal. */
export function schoolKey(school: string): string {
  const plain = fold(school)
    .replace('col.', 'college')
    .replace(/\bst\.?$/, 'state')
    .replace(/[^a-z]/g, '');
  return SCHOOL_ALIASES[plain] ?? plain;
}

export interface NamedPlayer {
  name: string;
  school: string | null;
  position: string;
}

const sameSchool = (a: NamedPlayer, b: NamedPlayer) =>
  schoolKey(a.school ?? '') === schoolKey(b.school ?? '');
const sameSurname = (a: NamedPlayer, b: NamedPlayer) =>
  nameWords(a.name).at(-1) === nameWords(b.name).at(-1);

/** For two reports of one pick, where a nickname or a missing school is no surprise. */
export const samePick = (a: NamedPlayer, b: NamedPlayer) =>
  nameKey(a.name) === nameKey(b.name) || (sameSurname(a, b) && sameSchool(a, b));

/**
 * Finds a player on a board. Without a full name match, a surname counts only when exactly one
 * player at that school and position has it.
 */
export function findPlayer<P extends NamedPlayer>(
  board: readonly P[],
  player: NamedPlayer,
): P | null {
  const named = board.filter((p) => nameKey(p.name) === nameKey(player.name));
  const exact = named.find((p) => sameSchool(p, player));
  if (exact) return exact;
  if (!player.school) return named.length === 1 ? named[0]! : null;
  const close = board.filter(
    (p) => p.position === player.position && sameSurname(p, player) && sameSchool(p, player),
  );
  return close.length === 1 ? close[0]! : null;
}
