import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
});

const meta = (page: Page, key: string) =>
  page.locator(`meta[property="${key}"], meta[name="${key}"]`).getAttribute('content');

/** Path, and the name of its screenshot. */
const PAGES = [
  ['/draft-order', 'draft-order'],
  ['/big-board', 'big-board'],
  ['/teams', 'teams'],
  ['/teams/ari', 'team-ari'],
  ['/gm-grades', 'gm-grades'],
  ['/methodology', 'methodology'],
  ['/about', 'about'],
  ['/privacy', 'privacy'],
  ['/terms', 'terms'],
] as const;

for (const [path, name] of PAGES) {
  test(`${path} is a plain page that holds up`, async ({ page }, { project }) => {
    const scripts: string[] = [];
    page.on('request', (request) => {
      if (request.resourceType() === 'script') scripts.push(request.url());
    });
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`${path}$`),
    );
    expect(await meta(page, 'twitter:card')).toBe('summary_large_image');
    expect(await meta(page, 'og:image')).toMatch(/^https?:\/\/.+\/api\/og\/site\.png$/);
    for (const data of await page.locator('script[type="application/ld+json"]').allTextContents()) {
      JSON.parse(data);
    }

    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `screenshots/${name}-${project.name}.png`, fullPage: true });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    expect(scripts).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test('the draft order explains its tiebreaker', async ({ page }) => {
  await page.goto('/draft-order');
  await expect(page.getByRole('heading', { name: /^Round / })).toHaveCount(7);
  await page.getByRole('button', { name: /^SOS/ }).click();
  await expect(page.getByText(/Strength of schedule: the combined/)).toBeVisible();
});

test('the big board filters by position and search', async ({ page }) => {
  await page.goto('/big-board');
  const rows = page.locator('tbody tr');
  const all = await rows.count();
  await page.getByRole('link', { name: 'QB', exact: true }).click();
  await expect(page).toHaveURL(/pos=QB/);
  const quarterbacks = await rows.count();
  expect(quarterbacks).toBeGreaterThan(0);
  expect(quarterbacks).toBeLessThan(all);
  await page.getByRole('searchbox').fill('nobody has this name');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('Nobody on the board matches that.')).toBeVisible();
});

test('GM grades filter, sort and open a report card', async ({ page }) => {
  await page.goto('/gm-grades');
  const rows = page.locator('tbody tr');
  const all = await rows.count();
  expect(all).toBeGreaterThan(40);
  await page.getByLabel('Active GMs only').check();
  await page.getByLabel('Sort by').selectOption('picks');
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page).toHaveURL(/sort=picks.*active=1/);
  const active = await rows.count();
  expect(active).toBeLessThan(all);
  await page.getByLabel(/Include provisional classes/).check();
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page).toHaveURL(/recent=1/);
  expect(await rows.count()).toBeGreaterThan(active);
  await expect(page.getByText('Provisional', { exact: true }).first()).toBeVisible();

  await rows.first().getByRole('link').click();
  await expect(page).toHaveURL(/\/gm-grades\/[a-z-]+$/);
  await expect(page.getByRole('heading', { name: 'Best picks' })).toBeVisible();
});

for (const slug of ['john-schneider', 'mike-borgonzi']) {
  test(`the report card of ${slug} holds up`, async ({ page, request }, { project }) => {
    const scripts: string[] = [];
    page.on('request', (r) => {
      if (r.resourceType() === 'script') scripts.push(r.url());
    });
    await page.goto(`/gm-grades/${slug}`);
    const image = new URL((await meta(page, 'og:image'))!).pathname;
    expect(image).toBe(`/api/og/gm/${slug}.png`);
    const png = await (await request.get(image)).body();
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    await page.evaluate(() => document.fonts.ready);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `screenshots/gm-${slug}-${project.name}.png`, fullPage: true });
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
    expect(scripts).toEqual([]);
    expect(problems).toEqual([]);
  });
}

test('a team page starts a mock as that team', async ({ page }) => {
  await page.goto('/teams/ARI');
  await expect(page).toHaveURL(/\/teams\/ari$/);
  await page.getByRole('link', { name: 'Mock as the Cardinals' }).click();
  await expect(page).toHaveURL(/\/simulator\?teams=ARI$/);
});

test('shared pages may be kept at the edge, and nothing personal is', async ({ request }) => {
  const edge = async (path: string) =>
    (await request.get(path, { maxRedirects: 0 })).headers()['cloudflare-cdn-cache-control'];
  for (const path of ['/draft-order', '/teams/kc', '/teams', '/big-board', '/simulator']) {
    expect(await edge(path), path).toBe('public, max-age=300, stale-while-revalidate=3600');
  }
  for (const path of ['/my-mocks', '/admin/draft-night', '/room/ABCDEF', '/teams/xyz']) {
    expect(await edge(path), path).toBe('no-store');
  }
});

test('unknown pages and teams are a 404', async ({ request }) => {
  for (const path of ['/teams/xyz', '/gm-grades/nobody-here', '/nothing-here']) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
    expect(await response.text()).toContain('That page does not exist');
  }
});

test('crawlers get a sitemap, robots rules and share cards', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain('Allow: /api/og/');
  expect(robots).toMatch(/Sitemap: https?:\/\/.+\/sitemap\.xml/);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  const paths = [...sitemap.matchAll(/<loc>(.+?)<\/loc>/g)].map(
    ([, url]) => new URL(url!).pathname,
  );
  expect(paths.length).toBeGreaterThanOrEqual(40);
  const codes = await Promise.all(paths.map(async (path) => (await request.get(path)).status()));
  expect(codes.every((code) => code === 200)).toBe(true);

  const card = await request.get('/api/og/site.png');
  expect(card.headers()['content-type']).toBe('image/png');
  expect(card.headers()['cache-control']).toBe('public, max-age=86400, s-maxage=604800');
  const png = await card.body();
  // Width and height sit at fixed offsets in a PNG header.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  expect((await request.get('/api/og/mock/doesnotexist.png')).status()).toBe(404);
});
