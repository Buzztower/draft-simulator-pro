import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Runs against whatever the site was built with. With a local Supabase the mock is saved and
 * opens at its own page. Without one, the draft has to finish with the report in the room.
 */
const canSave = !!process.env.PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SECRET_KEY;
const ROOM = '/simulator/draft?teams=DET&rounds=3&chaos=balanced&speed=fast&seed=7';

let problems: string[] = [];
test.beforeEach(({ page }) => {
  problems = [];
  page.on('console', (message) => {
    // Without a database the save answers 503, which the browser logs. That path is expected.
    if (message.type() === 'error' && !(!canSave && message.text().includes('503'))) {
      problems.push(message.text());
    }
  });
  page.on('pageerror', (error) => problems.push(error.message));
});
test.afterEach(() => expect(problems).toEqual([]));

const clock = (page: Page) => page.getByRole('region', { name: 'On the clock' });
const draftButton = (page: Page) => clock(page).getByRole('button', { name: /^Draft / });
const simButton = (page: Page) => clock(page).getByRole('button', { name: /^Sim to/ });

async function openRoom(page: Page, url = ROOM) {
  await page.goto(url);
  await page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));
}

async function checkPage(page: Page, name: string, project: string, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${name} overflows`).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `screenshots/${name}-${project}.png`, fullPage });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

/** On a saved mock: the share buttons, the link preview and the card it points to. */
async function checkSharing(page: Page) {
  const slug = new URL(page.url()).pathname.split('/').at(-1);
  const share = page.getByRole('region', { name: 'Share this mock' });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

  await share.getByRole('button', { name: 'Copy link' }).click();
  await expect(share.getByRole('button', { name: 'Link copied' })).toBeVisible();
  expect(await clipboard()).toMatch(new RegExp(`^https?://.+/mock/${slug}$`));
  await share.getByRole('button', { name: 'Copy Reddit table' }).click();
  await expect(share.getByRole('button', { name: 'Table copied' })).toBeVisible();
  expect(await clipboard()).toContain('|Pick|Player|Pos|School|Value|Grade|');
  const post = new URL(
    (await share.getByRole('link', { name: 'Share on X' }).getAttribute('href'))!,
  );
  expect(post.searchParams.get('text')).toMatch(/on my Lions 2027 mock draft/);
  expect(post.searchParams.get('url')).toContain(`/mock/${slug}`);

  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(new URL(image!).pathname).toBe(`/api/og/mock/${slug}.png`);
  const card = await page.request.get(`/api/og/mock/${slug}.png`);
  expect(card.headers()['content-type']).toBe('image/png');
  const png = await card.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  await expect(async () => {
    const done = await share.getByRole('img').evaluate((img: HTMLImageElement) => {
      img.scrollIntoView();
      return img.complete && img.naturalWidth;
    });
    expect(done).toBe(1200);
  }).toPass();
}

test('setup builds the draft', async ({ page }, { project }) => {
  await openRoom(page, '/simulator');
  await expect(page.getByRole('button', { name: 'Choose a team to start' })).toBeDisabled();
  await page.getByRole('button', { name: /Detroit Lions/ }).click();
  await page.getByText('3', { exact: true }).click();
  await page.getByText('Fast', { exact: true }).click();
  await page.getByRole('slider', { name: 'Chaos' }).fill('2');
  await page.getByText('Adjust the Lions').click();
  await page.getByRole('slider', { name: /^QB/ }).fill('5');
  await page.getByLabel(/Cap space/).fill('22.5');
  await checkPage(page, 'simulator', project.name, true);

  await page.getByRole('link', { name: 'Start mock draft' }).click();
  await expect(page).toHaveURL(/\/simulator\/draft\?teams=DET&rounds=3&chaos=wild&speed=fast/);
  await expect(page).toHaveURL(/cap=DET%3A22.5&seed=\d+/);
  await expect(clock(page)).toBeVisible();
});

test('three rounds with a trade, through to the report', async ({ page }, { project }) => {
  await openRoom(page);
  await simButton(page).click();
  await expect(draftButton(page)).toBeVisible();
  await checkPage(page, 'draft-room', project.name);

  // Move back one spot, which any team behind us accepts.
  await clock(page).getByRole('button', { name: 'Trade', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Propose a trade' });
  await dialog.getByRole('group', { name: 'You get' }).getByRole('checkbox').first().check();
  await expect(dialog.getByText('Likely to accept')).toBeVisible();
  await page.waitForTimeout(250); // Let the meter finish moving before the screenshot.
  await checkPage(page, 'trade', project.name);
  await dialog.getByRole('button', { name: 'Send offer' }).click();
  await expect(dialog).toBeHidden();

  const report = page.getByRole('heading', { name: 'Detroit Lions, 2027 mock draft' });
  const step = draftButton(page).or(simButton(page));
  await expect(async () => {
    if (await step.isVisible()) await step.click({ timeout: 1000 });
    await expect(report).toBeVisible({ timeout: 300 });
  }).toPass({ timeout: 30_000 });

  if (canSave) {
    await expect(page).toHaveURL(/\/mock\/[A-Za-z0-9_-]{10}$/);
    await expect(page.locator('astro-island')).toHaveCount(0);
    await checkSharing(page);
  } else {
    await expect(page.getByRole('alert')).toContainText('Saving mocks is not set up yet');
  }
  await expect(page.getByText(/^DET with [A-Z]+, at pick/)).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'How the grade adds up' })).toBeVisible();
  await checkPage(page, 'mock', project.name, true);
});

test('keyboard runs the room', async ({ page }) => {
  await openRoom(page);
  await simButton(page).click();
  await expect(draftButton(page)).toBeVisible();
  const first = await draftButton(page).textContent();
  await page.locator('body').press('ArrowDown');
  await expect(draftButton(page)).not.toHaveText(first!);
  await page.keyboard.press('t');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.keyboard.press('/');
  const search = page.getByRole('searchbox');
  await expect(search).toBeFocused();
  await page.keyboard.type('CB');
  await expect(draftButton(page)).toContainText('CB');
  await page.keyboard.press('Enter');
  await expect(simButton(page)).toBeVisible();
  await expect(page.getByText(/DET take .*CB\./)).toBeAttached();
});

test('a reload picks the draft back up', async ({ page }) => {
  await openRoom(page);
  await simButton(page).click();
  await expect(draftButton(page)).toBeVisible();
  const before = await clock(page).textContent();
  await page.reload();
  await expect(draftButton(page)).toBeVisible();
  expect(await clock(page).textContent()).toBe(before);
});

test('a refused offer can be countered', async ({ page }) => {
  await openRoom(page);
  await simButton(page).click();
  await expect(draftButton(page)).toBeVisible();
  await clock(page).getByRole('button', { name: 'Trade', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Propose a trade' });
  const send = dialog.getByRole('group', { name: 'You send' }).getByRole('checkbox');
  await send.first().uncheck();
  await send.nth(1).check();
  await dialog.getByRole('group', { name: 'You get' }).getByRole('checkbox').first().check();
  await dialog.getByRole('button', { name: 'Send offer' }).click();
  await expect(dialog.getByText(/wants? |needs a lot more/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Ask for a counter' }).click();
  await expect(dialog.getByText(/would do it if you add/)).toBeVisible();
});

test('prospect details open and close', async ({ page }, { project }) => {
  await openRoom(page);
  await page
    .getByRole('button', { name: /^Info on/ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toContainText('Board rank');
  await checkPage(page, 'prospect', project.name);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('bad settings go back to setup, and unknown mocks are a 404', async ({ page, request }) => {
  await page.goto('/simulator/draft?teams=XXX');
  await expect(page).toHaveURL(/\/simulator$/);
  expect((await request.get('/mock/doesnotexist')).status()).toBe(404);
});

test('saving needs a session', async ({ request }) => {
  const response = await request.post('/api/mocks', { data: {} });
  expect(response.status()).toBe(canSave ? 401 : 503);
});
