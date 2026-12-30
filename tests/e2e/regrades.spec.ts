import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { local, service, signIn } from './session';

test.skip(!local, 'Needs a local Supabase');

/** A made-up mock of a draft whose first three seasons are over. */
const PICKS = [
  { overall: 6, name: 'Test Star', position: 'RB', realPick: 8, realTeam: 'ATL', now: 210 },
  { overall: 34, name: 'Test Sleeper', position: 'WR', realPick: 177, realTeam: 'LAR', now: 190 },
  { overall: 81, name: 'Test Nobody', position: 'LB', realPick: null, realTeam: null, now: 0 },
];

test('a mock shows its grades year by year', async ({ page, context, baseURL }, { project }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  const userId = await signIn(context, baseURL!);
  const slug = `test-${crypto.randomUUID().slice(0, 12)}`;
  const saved = await service()
    .from('mocks')
    .insert({
      slug,
      user_id: userId,
      draft_year: 2023,
      user_teams: ['DET'],
      rounds: 3,
      settings_json: {
        teams: ['DET'],
        rounds: 3,
        chaos: 'balanced',
        speed: 'fast',
        needs: {},
        cap: {},
      },
      picks_json: PICKS.map(({ overall, name, position }) => ({
        overall,
        round: Math.ceil(overall / 32),
        pickInRound: 1,
        team: 'DET',
        prospectId: name,
        name,
        position,
        school: 'Test',
        rank: overall,
        grade: { score: 80, letter: 'B', note: 'Test data' },
      })),
      trades_json: [],
      grade_letter: 'B',
      grade_score: 80,
      grade_breakdown_json: { rows: [], teams: [] },
    })
    .select('id')
    .single();
  expect(saved.error).toBeNull();

  await page.goto(`/mock/${slug}`);
  await page.getByRole('link', { name: 'Regrade history' }).click();
  await expect(page).toHaveURL(/view=regrades$/);
  await expect(page.getByText(/We grade this mock again/)).toBeVisible();
  await expect(page.getByText('After the 2023 season')).toBeVisible();

  const { error } = await service()
    .from('mock_regrades')
    .insert(
      [71, 85].map((score, index) => ({
        mock_id: saved.data!.id,
        regrade_season: 2023 + index,
        score,
        grade_letter: score > 80 ? 'B+' : 'C+',
        breakdown_json: {
          year: index + 1,
          inProgress: false,
          delta: score - 80,
          steal: 34,
          bust: 81,
          picks: PICKS.map(({ now, ...pick }) => ({
            ...pick,
            team: 'DET',
            actual: now,
            expected: 130,
          })),
        },
      })),
    );
  expect(error).toBeNull();

  // A new address, because the last one may still be kept.
  await page.goto(`/mock/${slug}?view=regrades&again=1`);
  const years = page.getByRole('main').getByRole('list').last().getByRole('listitem');
  await expect(years).toHaveCount(4);
  await expect(years.nth(0)).toContainText('B');
  await expect(years.nth(1)).toContainText('\u22129.0 since draft day');
  await expect(years.nth(2)).toContainText('+5.0 since draft day');
  await expect(years.nth(3)).toContainText('After the 2025 season');
  await expect(page.getByText('You took them at 34. LAR took them at 177.')).toBeVisible();
  await expect(page.getByText('You took them at 81. Nobody drafted them.')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);

  await page.goto('/my-mocks');
  await page.getByRole('link', { name: 'Regrade history' }).click();
  const row = page.locator(`a[href="/mock/${slug}?view=regrades"]`);
  await expect(row).toContainText(/Draft day\s*B\s*Year 1\s*C\+\s*Year 2\s*B\+\s*Year 3\s*2025/);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `screenshots/my-mocks-regrades-${project.name}.png` });
  expect(problems).toEqual([]);
});
