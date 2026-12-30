import { expect, it } from 'vitest';
import { eventBody, eventUrl } from './event';

it('never sends a private link or draft settings', () => {
  expect(eventUrl('https://x.test/room/ABC234')).toBe('https://x.test/room');
  expect(eventUrl('https://x.test/mock/aBcD123456')).toBe('https://x.test/mock');
  expect(eventUrl('https://x.test/simulator/draft?teams=DET&seed=7')).toBe(
    'https://x.test/simulator/draft',
  );
});

it('sends property values as text', () => {
  const body = eventBody('x.test', 'https://x.test/', 'mock_started', { teams: 1, rounds: 3 });
  expect(JSON.parse(body)).toEqual({
    name: 'mock_started',
    domain: 'x.test',
    url: 'https://x.test/',
    props: { teams: '1', rounds: '3' },
  });
});
