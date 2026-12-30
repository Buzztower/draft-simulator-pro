/** Structured data and the list of pages search engines should know about. */
import { TEAMS, type Team } from '@/lib/draft/teams';
import { DRAFT_YEAR } from '@/lib/draft/year';
import { SITE_NAME } from './site';

export type JsonLd = Record<string, unknown>;

/** Safe inside a script tag: a "<" in the data can never close it. */
export const jsonLdText = (data: JsonLd | JsonLd[]) =>
  JSON.stringify(data).replaceAll('<', '\\u003c');

/** The address search engines should keep: no query, no trailing slash, no .html. */
export function canonicalUrl(pathname: string, site: string): string {
  const path = pathname.replace(/\.html$/, '').replace(/\/+$/, '');
  return new URL(path || '/', site).href;
}

export const teamPath = (team: Pick<Team, 'code'>) => `/teams/${team.code.toLowerCase()}`;

export const webApplication = (site: string): JsonLd => ({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: SITE_NAME,
  url: new URL('/', site).href,
  applicationCategory: 'SportsApplication',
  operatingSystem: 'Any',
  browserRequirements: 'Requires JavaScript',
  description: `Mock draft simulator for the ${DRAFT_YEAR} NFL Draft with trades and grades.`,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
});

/** Dates and place as announced by the league in 2026. */
export const draftEvent = (site: string): JsonLd => ({
  '@context': 'https://schema.org',
  '@type': 'SportsEvent',
  name: `${DRAFT_YEAR} NFL Draft`,
  sport: 'American football',
  startDate: '2027-04-29',
  endDate: '2027-05-01',
  eventStatus: 'https://schema.org/EventScheduled',
  eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
  location: {
    '@type': 'Place',
    name: 'National Mall',
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Washington',
      addressRegion: 'DC',
      addressCountry: 'US',
    },
  },
  organizer: { '@type': 'Organization', name: 'National Football League' },
  subjectOf: canonicalUrl('/draft-order', site),
});

export const breadcrumbs = (site: string, trail: [name: string, path: string][]): JsonLd => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: trail.map(([name, path], index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name,
    item: canonicalUrl(path, site),
  })),
});

export interface SitemapEntry {
  path: string;
  lastModified?: Date;
}

/** The big board is listed only once it holds real players. */
export function sitemapEntries(
  orderUpdated: Date,
  boardIsReal: boolean,
  gmPaths: readonly string[],
): SitemapEntry[] {
  return [
    { path: '/' },
    { path: '/simulator' },
    { path: '/rooms/new' },
    { path: '/draft-order', lastModified: orderUpdated },
    ...(boardIsReal ? [{ path: '/big-board' }] : []),
    { path: '/teams', lastModified: orderUpdated },
    ...TEAMS.map((team) => ({ path: teamPath(team), lastModified: orderUpdated })),
    { path: '/gm-grades' },
    ...gmPaths.map((path) => ({ path })),
    { path: '/methodology' },
    { path: '/about' },
    { path: '/privacy' },
    { path: '/terms' },
  ];
}

export function sitemapXml(entries: readonly SitemapEntry[], site: string): string {
  const urls = entries.map(({ path, lastModified }) => {
    const modified = lastModified ? `<lastmod>${lastModified.toISOString()}</lastmod>` : '';
    return `  <url><loc>${canonicalUrl(path, site)}</loc>${modified}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}
