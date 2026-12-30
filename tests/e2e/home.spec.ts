import { expect, test } from '@playwright/test';
import { healthReportSchema } from '../../src/lib/health';

test('home page renders cleanly', async ({ page }, testInfo) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText(
    'DraftSimulatorPro is not affiliated with, endorsed by, or sponsored by the NFL, NCAA, or any member club.',
  );

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  expect(problems).toEqual([]);

  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `screenshots/home-${testInfo.project.name}.png`, fullPage: true });
});

test('health endpoint returns a valid report', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  const report = healthReportSchema.parse(await response.json());
  expect(report.checks.worker.runtime).toBe('Cloudflare-Workers');
});
