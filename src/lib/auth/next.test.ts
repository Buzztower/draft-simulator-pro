import { expect, it } from 'vitest';
import { safeNext } from './next';

it.each(['/admin', '/my-mocks', '/rooms/new', '/room/ABC234'])('allows %s', (path) => {
  expect(safeNext(path)).toBe(path);
});

it.each([
  'https://evil.test',
  '//evil.test',
  '/room/ABC234/../../x',
  '/my-mocks?x=1',
  '/\\evil.test',
  null,
])('falls back for %s', (path) => {
  expect(safeNext(path)).toBe('/admin');
});
