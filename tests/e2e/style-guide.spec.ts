import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const pages = [
  { path: '/style-guide', name: 'style-guide', fullPage: true },
  { path: '/style-guide/draft-room', name: 'room-preview', fullPage: false },
];

/** Scrolls through the page so every client:visible island hydrates. */
async function hydrateAll(page: Page) {
  for (const island of await page.locator('astro-island').all()) {
    if (await island.locator('> *').first().isVisible()) {
      await island.locator('> *').first().scrollIntoViewIfNeeded();
      await expect(island).not.toHaveAttribute('ssr');
    }
  }
  await page.evaluate(() => window.scrollTo(0, 0));
}

for (const { path, name, fullPage } of pages) {
  test(`${path} is clean, accessible and fits`, async ({ page }, testInfo) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(error.message));

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await hydrateAll(page);
    await page.evaluate(() => document.fonts.ready);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);

    const small = await page.locator('a, button, input, select').evaluateAll((elements) =>
      elements
        .filter((el) => el.checkVisibility() && !el.matches('.sr-only'))
        .map((el) => {
          // A pick card link covers its card through ::after.
          const box = (el.closest('article') ?? el).getBoundingClientRect();
          return { text: el.textContent, width: box.width, height: box.height };
        })
        .filter(({ width, height }) => width < 44 || height < 44),
    );
    expect(small).toEqual([]);

    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axe.violations.map((v) => [v.id, v.nodes.map((n) => n.html)])).toEqual([]);
    expect(problems).toEqual([]);

    await page.screenshot({
      path: `screenshots/${name}-${testInfo.project.name}.png`,
      fullPage,
    });
  });
}

test('every tab stop shows a focus ring', async ({ page }) => {
  await page.goto('/style-guide');
  await hydrateAll(page);
  await page.locator('body').press('Tab');
  let stops = 0;
  const missing: string[] = [];
  for (; stops < 200; stops++) {
    const state = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const ringed = [el, el.closest('article')].some(
        (node) =>
          node &&
          parseFloat(getComputedStyle(node).outlineWidth) >= 2 &&
          getComputedStyle(node).outlineStyle !== 'none',
      );
      return { ringed, html: el.outerHTML.slice(0, 120) };
    });
    if (!state) break;
    if (!state.ringed) missing.push(state.html);
    await page.keyboard.press('Tab');
  }
  expect(stops).toBeGreaterThan(30);
  expect(missing).toEqual([]);
});

test('grade breakdown opens by keyboard, stays on screen and closes with Escape', async ({
  page,
}) => {
  await page.goto('/style-guide');
  const badge = page.getByRole('button', { name: 'Grade A-, show breakdown' });
  await badge.focus();
  await page.keyboard.press('Enter');
  const popover = page.getByRole('group', { name: 'Grade A- breakdown' });
  await expect(popover).toBeVisible();
  const box = (await popover.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
  await expect(badge).toBeFocused();
});

test('draft room preview drafts a player and switches views', async ({ page, isMobile }) => {
  await page.goto('/style-guide/draft-room');
  await hydrateAll(page);
  // Checked before any click, because clicking scrolls and would hide a bar cut off at load.
  const bar = (await page.getByRole('region', { name: 'On the clock' }).boundingBox())!;
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  if (isMobile) expect(bar.y + bar.height).toBeCloseTo(page.viewportSize()!.height, 0);

  await page.getByRole('button', { name: /Bryce Tolliver/ }).click();
  await page.getByRole('button', { name: 'Draft Tolliver' }).click();
  await expect(page.getByText('Pick is in')).toBeVisible();

  const board = page.getByRole('region', { name: 'Board', exact: true });
  if (isMobile) {
    await expect(board).toBeHidden();
    await page.getByRole('button', { name: 'Board', exact: true }).click();
  }
  await expect(board.getByText('Bryce Tolliver')).toBeVisible();
});

test('clock demo counts down', async ({ page }) => {
  await page.goto('/style-guide');
  await hydrateAll(page);
  await page.getByRole('button', { name: 'Start clock' }).click();
  await expect(page.getByText('0:22')).toBeVisible();
});
