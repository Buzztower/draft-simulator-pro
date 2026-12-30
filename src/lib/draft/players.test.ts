import { expect, it } from 'vitest';
import { findPlayer, nameKey, samePick, schoolKey } from './players';

const player = (name: string, school: string | null = 'Test U', position = 'WR') => ({
  name,
  school,
  position,
});

it.each([
  ['Marvin Harrison Jr.', 'marvin harrison'],
  ["Ja'Marr Chase", 'JaMarr Chase'],
  ['Amon-Ra St. Brown', 'Amon Ra St Brown'],
  ['José Ramírez III', 'Jose Ramirez'],
])('%s is %s', (a, b) => expect(nameKey(a)).toBe(nameKey(b)));

it('matches schools without merging different ones', () => {
  expect(schoolKey('Ohio St.')).toBe(schoolKey('Ohio State'));
  expect(schoolKey('Miami (FL)')).toBe(schoolKey('Miami'));
  expect(schoolKey('Miami (OH)')).not.toBe(schoolKey('Miami'));
  expect(schoolKey('Boston Col.')).toBe(schoolKey('Boston College'));
});

it('sees through nicknames only at the same school', () => {
  expect(samePick(player('Cam Test'), player('Cameron Test'))).toBe(true);
  expect(samePick(player('Cam Test'), player('Cameron Test', 'Other U'))).toBe(false);
  expect(samePick(player('Cam Test'), player('Cam Test', null))).toBe(true);
});

it('finds a player on a board, and guesses only when there is one candidate', () => {
  const board = [player('Cam Test'), player('Al Same', 'A'), player('Al Same', 'B')];
  expect(findPlayer(board, player('Cam Test Jr.'))).toBe(board[0]);
  expect(findPlayer(board, player('Cameron Test'))).toBe(board[0]);
  expect(findPlayer(board, player('Cameron Test', 'Test U', 'QB'))).toBeNull();
  expect(findPlayer(board, player('Al Same', 'B'))).toBe(board[2]);
  expect(findPlayer(board, player('Al Same', null))).toBeNull();
  expect(findPlayer(board, player('Cam Test', null))).toBe(board[0]);
  expect(findPlayer(board, player('Al Same', 'C'))).toBeNull();
});
