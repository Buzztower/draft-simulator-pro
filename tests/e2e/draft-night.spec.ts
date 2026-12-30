import { expect, test, type Page } from '@playwright/test';
import { checkPage, finishRoom, startedRoom, watchConsole } from './rooms';
import { hydrated, local, service, signIn } from './session';

/**
 * Enters ten made-up "real" picks and follows a finished room's leaderboard. Everything written
 * here is test data in a local database, and is removed at the end.
 */
test.skip(!local, 'needs a local Supabase');
test.skip(({ isMobile }) => isMobile, 'one browser is enough to change shared data');
test.describe.configure({ mode: 'serial' });

async function clear() {
  for (const table of ['real_draft_picks', 'nflverse_draft_picks']) {
    const { error } = await service().from(table).delete().eq('season', 2027);
    if (error) throw error;
  }
}
test.beforeAll(async () => void (local && (await clear())));
test.afterAll(async () => void (local && (await clear())));

interface Player {
  id: string;
  name: string;
  position: string;
}

const phone = (page: Page) => page.setViewportSize({ width: 390, height: 844 });
const laptop = (page: Page) => page.setViewportSize({ width: 1440, height: 900 });

test('ten real picks reach an open leaderboard within a second each', async ({
  browser,
  context,
  baseURL,
}, testInfo) => {
  test.setTimeout(120_000);
  const guest = await browser.newContext({ baseURL });
  const { code } = await startedRoom(
    context,
    guest,
    baseURL!,
    { mode: 'slow', timerSec: 28800, name: 'Sunday night mock' },
    10,
  );
  const room = await finishRoom(code, context, guest);
  const slots = room.board.slots as { overall: number; team: string }[];
  const players = new Map((room.board.prospects as Player[]).map((p) => [p.id, p]));
  const mocked = (overall: number) =>
    players.get(room.picks.find((p: { overall: number }) => p.overall === overall).prospectId)!;
  const team = (overall: number) => slots[overall - 1]!.team;
  const drafted = new Set(room.picks.map((p: { prospectId: string }) => p.prospectId));
  /** Someone nobody in the room took, at another position than the pick mocked there. */
  const used = new Set<string>();
  const stranger = (overall: number) => {
    const found = [...players.values()].find(
      (p) => !drafted.has(p.id) && !used.has(p.id) && p.position !== mocked(overall).position,
    )!;
    used.add(found.id);
    return found;
  };

  // Ana made the odd picks and Ben the even ones.
  const real: {
    player?: Player;
    custom?: string;
    team?: string;
    points: [Ana: number, Ben: number];
  }[] = [
    { player: mocked(1), points: [25, 0] }, // Ana's first pick, exactly.
    { player: mocked(4), points: [0, 12] }, // Ben had them two picks later.
    { player: stranger(3), points: [0, 0] },
    { player: mocked(2), points: [0, 12] },
    { player: mocked(5), team: team(7), points: [12, 0] }, // Right pick, but it was traded.
    { custom: mocked(6).position, points: [0, 5] }, // Not on the board. Only the position fits.
    { player: stranger(7), points: [0, 0] },
    { player: mocked(9), points: [12, 0] },
    { player: stranger(9), points: [0, 0] },
    { player: mocked(8), team: team(8), points: [0, 18] }, // Traded down, same player.
  ];

  const viewer = await context.newPage();
  const problems = watchConsole(viewer);
  // Nothing is in yet, so the tab says what is coming.
  await viewer.goto(`/room/${code}/leaderboard?view=real`);
  await expect(viewer.getByText('Unlocks on draft night')).toBeVisible();
  await expect
    .poll(() => viewer.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name)))
    .toContainEqual(expect.stringContaining('leaderboard')); // Read again once connected.

  const adminContext = await browser.newContext({ baseURL });
  await signIn(adminContext, baseURL!, true);
  const admin = await adminContext.newPage();
  problems.push(...watchConsole(admin));
  await admin.goto('/admin/draft-night');
  await hydrated(admin);
  await expect(admin.getByText('Rehearsal.')).toBeVisible();

  const player = admin.getByLabel('Player', { exact: true });
  const options = admin.getByRole('listbox', { name: 'Players' }).getByRole('option');
  const total = (name: string) =>
    viewer
      .getByRole('list', { name: 'Standings' })
      .getByRole('listitem')
      .filter({ has: viewer.getByRole('heading', { name: new RegExp(`^${name}`) }) });
  const sums: [number, number] = [0, 0];
  const waits: number[] = [];
  for (const [index, pick] of real.entries()) {
    const overall = index + 1;
    await expect(
      admin.getByRole('heading', { name: `Pick ${overall}`, exact: true }),
    ).toBeVisible();
    await expect(player).toBeFocused();
    const started = Date.now();
    if (pick.team) {
      const select = admin.getByLabel('Team (change if traded)');
      await player.press('Shift+Tab');
      await expect(select).toBeFocused();
      await select.selectOption(pick.team);
      await select.press('Enter');
      await expect(player).toBeFocused();
    }
    await admin.keyboard.type(pick.player?.name ?? 'Test Unlisted');
    if (pick.custom) {
      await expect(options).toHaveCount(1);
      await admin.keyboard.press('Enter');
      await admin.getByLabel('Position').selectOption(pick.custom);
    } else {
      await expect(options.first()).toContainText(pick.player!.name);
    }
    if (overall === 5) await checkPage(admin, 'draft-night-entry', testInfo.project.name);
    const sent = Date.now();
    await admin.keyboard.press('Enter');
    sums[0] += pick.points[0];
    sums[1] += pick.points[1];
    const count = `${overall} real ${overall === 1 ? 'pick' : 'picks'} in.`;
    // Not expect(), which checks at ever longer intervals and would round the time up.
    await viewer.getByText(count).waitFor({ timeout: 5000 });
    waits.push(Date.now() - sent);
    if (overall !== 5) expect(sent - started, `entering pick ${overall}`).toBeLessThan(3000);
    await expect(total('Ana')).toContainText(new RegExp(`\\b${sums[0]}\\s*points?`));
    await expect(total('Ben')).toContainText(new RegExp(`\\b${sums[1]}\\s*points?`));
  }
  console.log(`Leaderboard updated after ${waits.join(', ')} ms`);
  expect(Math.max(...waits)).toBeLessThan(1000);
  expect(sums).toEqual([49, 47]);

  const crystal = viewer.getByRole('region', { name: 'Crystal Ball' });
  await expect(crystal).toContainText('Ana');
  await expect(crystal).toContainText(mocked(1).name);
  // Pick 3 is the most valuable one spent on somebody still waiting after ten.
  const whiff = viewer.getByRole('region', { name: 'Biggest whiff' });
  await expect(whiff).toContainText('Ana');
  await expect(whiff).toContainText(mocked(3).name);

  // An open list stays open when the next pick lands.
  await viewer.getByText("Ben's picks").click();
  await player.fill(stranger(11).name);
  await player.press('Enter');
  await expect(viewer.getByText('11 real picks in.')).toBeVisible();
  await expect(viewer.locator('details[open]')).toHaveCount(1);
  await checkPage(viewer, 'room-bragging', 'desktop', true);
  await checkPage(admin, 'draft-night-ten', 'desktop', true);
  for (const [page, name] of [
    [viewer, 'room-bragging'],
    [admin, 'draft-night-ten'],
  ] as const) {
    await phone(page);
    await checkPage(page, name, 'mobile', true);
    await laptop(page);
  }

  // A new address with each change, or the old picture would stay.
  await expect(viewer.getByAltText('The standings as a card')).toHaveAttribute(
    'src',
    /v=11\.49\.47$/,
  );
  // The card needs no sign-in, and a room that is not finished has none.
  const card = await admin.request.get(`/api/og/room/${code}.png`);
  expect(card.status()).toBe(200);
  expect(card.headers()['cache-control']).toContain('max-age=60');
  const png = await card.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  await testInfo.attach('card', { body: png, contentType: 'image/png' });
  const { writeFile } = await import('node:fs/promises');
  await writeFile('screenshots/og-room.png', png);
  expect((await admin.request.get('/api/og/room/ZZZZZZ.png')).status()).toBe(404);
  expect(problems).toEqual([]);

  // Someone who has gone cannot go twice.
  const twice = await admin.request.post('/api/admin/draft-picks', {
    data: { overall: 12, round: 1, team: team(12), prospectId: mocked(1).id },
  });
  expect(twice.status()).toBe(409);
  await guest.close();
  await adminContext.close();
});

test('mistakes can be fixed, and nflverse settles the rest', async ({ context, page, baseURL }) => {
  await signIn(context, baseURL!, true);
  const { data: entered } = await service()
    .from('real_draft_picks')
    .select('overall_pick, round, team_code, player_name, position, school')
    .eq('season', 2027)
    .order('overall_pick');
  expect(entered).toHaveLength(11);

  const problems = watchConsole(page);
  await page.goto('/admin/draft-night');
  await hydrated(page);
  await page.getByRole('button', { name: 'Check picks' }).click();
  await expect(page.getByText('nflverse has not published this draft yet.')).toBeVisible();

  // nflverse agrees on nine, has another team at pick 5, and knows a pick we never entered.
  // Ours has a pick 11 that it does not.
  const theirs = entered!.slice(0, 10).map((pick) => ({ ...pick, season: 2027 }));
  theirs[4]!.team_code = 'KC';
  theirs.push({ ...theirs[0]!, overall_pick: 12, player_name: 'Test Latecomer' });
  const { error } = await service().from('nflverse_draft_picks').insert(theirs);
  expect(error).toBeNull();

  await page.getByRole('button', { name: 'Check picks' }).click();
  await expect(page.getByText('9 picks match, 3 differ.')).toBeVisible();
  const differences = page.getByRole('list', { name: 'Differences' }).getByRole('listitem');
  await expect(differences).toHaveCount(3);
  await checkPage(page, 'draft-night-nflverse', 'desktop', true);
  await phone(page);
  await checkPage(page, 'draft-night-nflverse', 'mobile', true);
  await laptop(page);
  await page.getByRole('button', { name: 'Confirm 9 matches' }).click();
  await expect(page.getByText('9 picks taken from nflverse. 9 picks match')).toBeVisible();
  await page.getByRole('button', { name: 'Use it for pick 5' }).click();
  await expect(differences).toHaveCount(2);
  await page.getByRole('button', { name: 'Use it for pick 12' }).click();
  await expect(differences).toHaveCount(1);

  await page.getByRole('button', { name: 'Remove pick 11' }).click();
  await page.getByRole('button', { name: 'Really remove pick 11' }).click();
  await expect(page.getByText('Pick 11 removed.')).toBeVisible();

  // Saving over a pick replaces it.
  await page.getByRole('button', { name: 'Edit pick 12' }).click();
  await expect(page.getByText('Already in: Test Latecomer')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByLabel('Player', { exact: true }).fill(entered![10]!.player_name);
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => {
      const { data } = await service()
        .from('real_draft_picks')
        .select('player_name, source')
        .eq('season', 2027)
        .eq('overall_pick', 12)
        .single();
      return data;
    })
    .toEqual({ player_name: entered![10]!.player_name, source: 'manual' });

  await page.getByRole('button', { name: 'Clear test picks' }).click();
  await page.getByRole('button', { name: 'Really clear every test pick?' }).click();
  await expect(page.getByText('Every test pick is gone.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pick 1', exact: true })).toBeVisible();
  const { count } = await service()
    .from('real_draft_picks')
    .select('*', { count: 'exact', head: true })
    .eq('season', 2027);
  expect(count).toBe(0);
  expect(problems).toEqual([]);
});
