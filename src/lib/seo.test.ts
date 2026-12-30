import { describe, expect, it } from 'vitest';
import {
  breadcrumbs,
  canonicalUrl,
  draftEvent,
  jsonLdText,
  sitemapEntries,
  sitemapXml,
} from './seo';

const SITE = 'https://x.test';

describe('canonicalUrl', () => {
  it.each([
    ['/', 'https://x.test/'],
    ['/teams/ari/', 'https://x.test/teams/ari'],
    ['/about.html', 'https://x.test/about'],
  ])('%s', (path, expected) => expect(canonicalUrl(path, SITE)).toBe(expected));
});

it('structured data cannot close its script tag', () => {
  const text = jsonLdText({ name: '</script><b>' });
  expect(text).not.toContain('<');
  expect(JSON.parse(text)).toEqual({ name: '</script><b>' });
});

it('numbers breadcrumbs from 1', () => {
  const data = breadcrumbs(SITE, [
    ['Home', '/'],
    ['Teams', '/teams'],
  ]);
  expect(data.itemListElement).toMatchObject([
    { position: 1, item: 'https://x.test/' },
    { position: 2, item: 'https://x.test/teams' },
  ]);
});

it('gives the draft event the fields search engines require', () => {
  expect(draftEvent(SITE)).toMatchObject({
    name: '2027 NFL Draft',
    startDate: '2027-04-29',
    location: { name: 'National Mall' },
  });
});

describe('sitemap', () => {
  const updated = new Date('2026-12-30T12:00:00Z');
  it('lists every team, and the board only when it is real', () => {
    const paths = sitemapEntries(updated, false, ['/gm-grades/a-b']).map((entry) => entry.path);
    expect(paths.filter((path) => path.startsWith('/teams/'))).toHaveLength(32);
    expect(paths).toContain('/teams/ari');
    expect(paths).toContain('/gm-grades/a-b');
    expect(paths).not.toContain('/big-board');
    expect(sitemapEntries(updated, true, []).map((entry) => entry.path)).toContain('/big-board');
  });
  it('writes absolute addresses and dates', () => {
    const xml = sitemapXml([{ path: '/draft-order', lastModified: updated }], SITE);
    expect(xml).toContain(
      '<loc>https://x.test/draft-order</loc><lastmod>2026-12-30T12:00:00.000Z</lastmod>',
    );
  });
});
