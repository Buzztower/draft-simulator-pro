import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { emailedLink, hydrated, local, mailUrl, service, signIn } from './session';

/** Draft rooms need a local Supabase with Realtime. See "Tests with a database" in the README. */
test.skip(!local, 'needs a local Supabase');

const clock = (page: Page) => page.getByRole('region', { name: 'On the clock' });
const draftButton = (page: Page) => clock(page).getByRole('button', { name: /^Draft / });
const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Draft room views' }).getByRole('button', { name });

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}

async function checkPage(page: Page, name: string, project: string, fullPage = false) {
  await page.evaluate(() => document.fonts.ready);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, `${name} overflows`).toBeLessThanOrEqual(0);
  // Lets colour transitions finish, which would otherwise fail the contrast check.
  await page.waitForTimeout(250);
  await page.screenshot({ path: `screenshots/${name}-${project}.png`, fullPage });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

async function send(request: APIRequestContext, path: string, data: object = {}) {
  const response = await request.post(`/api/rooms${path}`, { data });
  return { status: response.status(), body: await response.json() };
}

async function ok(request: APIRequestContext, path: string, data: object = {}) {
  const { status, body } = await send(request, path, data);
  expect(status, `${path}: ${JSON.stringify(body)}`).toBe(200);
  return body;
}

/** The first teams to pick in the 2027 order. */
async function draftOrder() {
  const { data: slots } = await service()
    .from('draft_order_slots')
    .select('current_team')
    .eq('season', 2027)
    .order('overall_pick')
    .limit(32);
  return slots!.map((s) => s.current_team as string);
}

async function readRoom(code: string) {
  const { data } = await service().rpc('load_room', { p_code: code });
  return data;
}

/** Two people in a room that has started. The first runs pick 1 and the second pick 2. */
async function startedRoom(
  host: BrowserContext,
  guest: BrowserContext,
  baseURL: string,
  settings: { mode?: string; timerSec?: number; rounds?: number } = {},
) {
  await signIn(host, baseURL);
  await signIn(guest, baseURL);
  const order = await draftOrder();
  const { code } = await ok(host.request, '', {
    name: 'Test room',
    displayName: 'Ana',
    rounds: 1,
    mode: 'live',
    timerSec: 60,
    chaos: 'balanced',
    ...settings,
  });
  await ok(guest.request, `/${code}/join`, { displayName: 'Ben' });
  const [first, second] = [order[0]!, order.find((team) => team !== order[0])!];
  await ok(host.request, `/${code}/claim`, { team: first, claimed: true });
  await ok(guest.request, `/${code}/claim`, { team: second, claimed: true });
  await ok(host.request, `/${code}/start`);
  // The room keeps its own copy of the board. The admin tests change the shared one meanwhile.
  const { prospects } = (await readRoom(code)).board;
  const players = prospects as { id: string }[];
  return { code: code as string, first, second, order, players };
}

test('two guests join, claim, draft, trade and talk without a reload', async ({
  browser,
  page: ana,
  contextOptions,
}, { project }) => {
  test.setTimeout(90_000);
  const order = await draftOrder();
  const [first, second] = [order[0]!, order.find((team) => team !== order[0])!];
  const problems = watchConsole(ana);

  await ana.goto('/rooms/new');
  await hydrated(ana);
  await ana.getByLabel('Room name').fill('Sunday night mock');
  await ana.getByLabel('Your name').fill('Ana');
  await ana.getByText('1', { exact: true }).click();
  await ana.getByText('2 min', { exact: true }).click();
  await checkPage(ana, 'room-new', project.name, true);
  await ana.getByRole('button', { name: 'Open the room' }).click();
  await expect(ana).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
  const url = ana.url();

  const context = await browser.newContext(contextOptions);
  const ben = await context.newPage();
  problems.push(...watchConsole(ben));
  await ben.goto(url.replace(/[A-Z0-9]{6}$/, (code) => code.toLowerCase()));
  await expect(ben).toHaveURL(url);
  await expect(ben.getByText('Ana invited you to')).toBeVisible();
  await checkPage(ben, 'room-join', project.name);
  await hydrated(ben);
  await ben.getByLabel('Your name').fill('ana');
  await ben.getByRole('button', { name: 'Join the room' }).click();
  await expect(ben.getByRole('alert')).toContainText('already uses that name');
  problems.length = 0; // The browser logs the refused request.
  await ben.getByLabel('Your name').fill('Ben');
  await ben.getByRole('button', { name: 'Join the room' }).click();
  await expect(ben.getByRole('heading', { name: 'Claim your teams' })).toBeVisible();
  await hydrated(ben);
  await hydrated(ana);

  // Everyone sees who is here and who took what.
  await expect(ana.getByText('Ben, online')).toBeAttached();
  await expect(ana.getByText('Ben joined').first()).toBeVisible();
  const tile = (page: Page, team: string) =>
    page.getByRole('region', { name: 'Claim your teams' }).getByRole('button', {
      name: new RegExp(`^${team} `),
    });
  await expect(ana.getByRole('button', { name: 'Claim a team to start' })).toBeDisabled();
  await tile(ana, first).click();
  await expect(tile(ana, first)).toHaveAttribute('aria-pressed', 'true');
  await expect(tile(ben, first)).toHaveCount(0);
  await tile(ben, second).click();
  await expect(tile(ana, second)).toHaveCount(0);
  await expect(ben.getByText('Ana starts the draft')).toBeVisible();
  await checkPage(ana, 'room-lobby', project.name, true);

  await ana.getByRole('button', { name: 'Start the draft' }).click();
  await expect(draftButton(ana)).toBeVisible();
  await expect(clock(ben)).toContainText('You pick at');
  await hydrated(ana);
  await hydrated(ben);
  for (const page of [ana, ben]) {
    await page.evaluate(() => Object.assign(window, { sameLoad: true }));
  }

  // Ana picks, and Ben's screen moves on by itself, with a fresh clock.
  const label = await draftButton(ana).textContent();
  await draftButton(ana).click();
  await expect(draftButton(ben)).toBeVisible({ timeout: 5000 });
  await expect(
    ben.getByText(new RegExp(`Pick 1: ${first} take ${label!.slice(6)}`)),
  ).toBeAttached();
  await expect(ben.getByRole('timer')).toHaveText(/^(2:00|1:5\d)$/);
  await expect(ana.getByRole('timer')).toHaveText(/^(2:00|1:5\d)$/);
  await expect(clock(ana)).toContainText('Ben');
  await checkPage(ben, 'room-live', project.name);

  // Ben offers Ana a trade, and she takes it.
  await clock(ben).getByRole('button', { name: 'Trade', exact: true }).click();
  const dialog = ben.getByRole('dialog', { name: 'Propose a trade' });
  await dialog.getByLabel('Trade with').selectOption(first);
  const give = dialog.getByRole('group', { name: 'You send' }).getByRole('checkbox');
  await give.first().uncheck();
  await give.nth(1).check();
  await dialog.getByRole('group', { name: 'You get' }).getByRole('checkbox').first().check();
  await expect(dialog.getByText(`Ana runs ${first} and will decide.`)).toBeVisible();
  await checkPage(ben, 'room-trade', project.name);
  await dialog.getByRole('button', { name: 'Send offer' }).click();
  await expect(dialog).toBeHidden();
  const offer = ana.getByRole('region', { name: 'Trade offer' });
  await expect(offer).toContainText(`Ben (${second}) wants to trade with ${first}`);
  await checkPage(ana, 'room-offer', project.name);
  await offer.getByRole('button', { name: 'Accept' }).click();
  await expect(offer).toBeHidden();

  // Chat and the log reach both.
  if (project.name === 'mobile') {
    await tab(ana, 'Room').click();
    await tab(ben, 'Room').click();
  }
  await ana.getByLabel('Message the room').fill('Good doing business');
  await ana.getByLabel('Message the room').press('Enter');
  const log = ben.getByRole('list', { name: 'Room messages' });
  await expect(log).toContainText('Good doing business');
  await expect(log).toContainText(`${second} (Ben) and ${first} (Ana) made a trade`);
  await checkPage(ana, 'room-chat', project.name);

  // The host stops the clock, and it stays stopped on both screens.
  await expect(ben.getByRole('group', { name: 'Host controls' })).toHaveCount(0);
  await ana.getByRole('button', { name: 'Pause' }).click();
  await expect(clock(ben).getByText('Paused', { exact: true })).toBeVisible();
  await expect(clock(ben).getByRole('button', { name: 'Clock is paused' })).toBeDisabled();
  await ana.getByRole('button', { name: 'Resume' }).click();
  await expect(draftButton(ben)).toBeEnabled();
  await ana.getByRole('button', { name: 'Undo pick' }).click();
  await expect(draftButton(ana)).toBeVisible();
  await expect(clock(ben)).toContainText('Ana');

  for (const page of [ana, ben]) {
    expect(await page.evaluate(() => 'sameLoad' in window), 'no page reloaded').toBe(true);
  }
  expect(problems).toEqual([]);
  await context.close();
});

test.describe('rules', () => {
  test.skip(({ isMobile }) => isMobile, 'nothing here depends on the screen');

  test('only one of many picks for the same slot counts', async ({ browser, context, baseURL }) => {
    const guest = await browser.newContext({ baseURL });
    const { code, players } = await startedRoom(context, guest, baseURL!);

    const early = await send(guest.request, `/${code}/pick`, {
      overall: 1,
      prospectId: players[0]!.id,
    });
    expect(early.status, 'not their turn').toBe(403);

    const tries = await Promise.all(
      players
        .slice(0, 12)
        .map(({ id }) => send(context.request, `/${code}/pick`, { overall: 1, prospectId: id })),
    );
    const statuses = tries.map(({ status }) => status).sort();
    expect(statuses).toEqual([200, ...Array(11).fill(409)]);
    const room = await readRoom(code);
    expect(room.picks).toHaveLength(1);
    expect(room.currentPick).toBe(2);

    const again = await send(guest.request, `/${code}/pick`, {
      overall: 2,
      prospectId: room.picks[0].prospectId,
    });
    expect(again.status, 'a drafted player').toBe(409);

    // A person's pick and the auto-pick landing together still make one pick.
    await service()
      .from('rooms')
      .update({ pick_deadline_at: new Date(Date.now() - 1000).toISOString() })
      .eq('code', code);
    await Promise.all([
      send(guest.request, `/${code}/pick`, { overall: 2, prospectId: players[40]!.id }),
      ...Array.from({ length: 5 }, () => send(context.request, `/${code}/advance`)),
    ]);
    expect((await readRoom(code)).picks).toHaveLength(2);
    await guest.close();
  });

  test('rooms are closed to outsiders, and only the host runs them', async ({
    browser,
    context,
    playwright,
    baseURL,
  }) => {
    const guest = await browser.newContext({ baseURL });
    const { code, players, first, second } = await startedRoom(context, guest, baseURL!);
    const pick = { overall: 1, prospectId: players[0]!.id };
    const unknown = { ...pick, prospectId: crypto.randomUUID() };
    expect((await send(context.request, `/${code}/pick`, unknown)).status).toBe(422);

    const nobody = await playwright.request.newContext({ baseURL });
    expect((await send(nobody, `/${code}/pick`, pick)).status).toBe(401);
    expect((await send(nobody, '', {})).status).toBe(401);

    const outsider = await browser.newContext({ baseURL });
    await signIn(outsider, baseURL!);
    for (const [path, body] of [
      ['pick', pick],
      ['advance', {}],
      ['messages', { body: 'hi' }],
      ['host', { action: 'pause' }],
      [
        'trades',
        {
          fromTeam: first,
          toTeam: second,
          offered: [{ kind: 'current', overall: 1 }],
          requested: [{ kind: 'current', overall: 2 }],
        },
      ],
    ] as const) {
      expect((await send(outsider.request, `/${code}/${path}`, body)).status, path).toBe(404);
    }
    expect((await send(guest.request, `/${code}/host`, { action: 'pause' })).status).toBe(403);
    expect((await send(guest.request, `/${code}/pick`, { overall: 'x' })).status).toBe(400);
    expect((await send(context.request, `/${code}/start`)).status).toBe(409);
    const theft = await send(guest.request, `/${code}/trades`, {
      fromTeam: first,
      toTeam: second,
      offered: [{ kind: 'current', overall: 1 }],
      requested: [{ kind: 'current', overall: 2 }],
    });
    expect(theft.status, "offering someone else's pick").toBe(403);
    expect((await readRoom(code)).picks).toHaveLength(0);
    await Promise.all([nobody.dispose(), outsider.close(), guest.close()]);
  });

  test('CPU teams answer trades at once', async ({ browser, context, baseURL }) => {
    const guest = await browser.newContext({ baseURL });
    const { code, first, second, order } = await startedRoom(context, guest, baseURL!);
    const cpuPick = order.findIndex((team) => team !== first && team !== second) + 1;
    const trade = {
      fromTeam: first,
      toTeam: order[cpuPick - 1],
      offered: [{ kind: 'current', overall: 1 }],
      requested: [{ kind: 'current', overall: cpuPick }],
    };
    const greedy = await send(guest.request, `/${code}/trades`, {
      ...trade,
      fromTeam: second,
      offered: [{ kind: 'future', yearsAway: 2, round: 4, originalTeam: second }],
    });
    expect(greedy.status).toBe(422);
    expect(await ok(context.request, `/${code}/trades`, trade)).toEqual({ done: true });
    const room = await readRoom(code);
    expect(room.trades).toHaveLength(1);
    // The pick on the clock now belongs to the CPU, so it gets the short clock.
    expect(Date.parse(room.deadlineAt) - Date.parse(room.now)).toBeLessThan(3000);
    await guest.close();
  });

  test('the clock running out makes the pick, watched or not', async ({
    browser,
    context,
    page,
    baseURL,
  }) => {
    const guest = await browser.newContext({ baseURL });
    const { code, first } = await startedRoom(context, guest, baseURL!);
    const setClock = (ms: number) =>
      service()
        .from('rooms')
        .update({ pick_deadline_at: new Date(Date.now() + ms).toISOString() })
        .eq('code', code);

    // Nobody has the room open, so the cron trigger does it.
    await setClock(-1000);
    expect((await page.request.get('/cdn-cgi/handler/scheduled')).ok()).toBe(true);
    let room = await readRoom(code);
    expect(room.picks).toEqual([expect.objectContaining({ overall: 1, auto: true, userId: null })]);
    expect(room.messages.at(-1).body).toBe(`Time ran out for ${first}, so the CPU picked`);
    expect(Date.parse(room.deadlineAt)).toBeGreaterThan(Date.parse(room.now));
    // Running again with time on the clock does nothing.
    await page.request.get('/cdn-cgi/handler/scheduled');
    expect((await readRoom(code)).picks).toHaveLength(1);

    // With the room open, the browser asks as soon as time is up, then paces the CPU teams.
    await setClock(3000);
    await page.goto(`/room/${code}`);
    await expect(clock(page).getByText('2', { exact: true })).toBeVisible();
    await expect(async () => {
      room = await readRoom(code);
      expect(room.picks.length).toBeGreaterThanOrEqual(4);
    }).toPass({ timeout: 20_000 });
    expect(room.picks[1].auto).toBe(true);
    await guest.close();
  });

  test('leaving hands your teams to the CPU', async ({ browser, context, baseURL }) => {
    const guest = await browser.newContext({ baseURL });
    const { code, players } = await startedRoom(context, guest, baseURL!, {
      mode: 'slow',
      timerSec: 14400,
    });
    await ok(context.request, `/${code}/pick`, { overall: 1, prospectId: players[0]!.id });
    const ben = (await readRoom(code)).members.find((m: { name: string }) => m.name === 'Ben');
    await ok(guest.request, `/${code}/remove`, { userId: ben.userId });
    const room = await readRoom(code);
    expect(room.members).toHaveLength(1);
    // Nobody waits four hours for someone who has gone.
    expect(room.picks.length).toBeGreaterThan(1);
    expect((await send(guest.request, `/${code}/advance`)).status).toBe(404);
    await guest.close();
  });
});

test('a slow draft runs to the leaderboard and shows up in My mocks', async ({
  browser,
  context,
  page,
  baseURL,
}, { project }) => {
  const guest = await browser.newContext({ baseURL });
  const problems = watchConsole(page);
  const { code, players } = await startedRoom(context, guest, baseURL!, {
    mode: 'slow',
    timerSec: 28800,
  });
  await ok(context.request, `/${code}/pick`, { overall: 1, prospectId: players[0]!.id });
  await page.goto(`/room/${code}`);
  await expect(page.getByRole('timer')).toHaveText(/^(8:00:00|7:59:\d\d)$/);
  // CPU teams go straight away in a slow draft, so the last pick by a person finishes it.
  for (let room = await readRoom(code); room.status === 'active'; room = await readRoom(code)) {
    const mine = room.board.slots[room.currentPick - 1].team;
    const ben = room.members.find((m: { name: string }) => m.name === 'Ben');
    const by = ben.teams.includes(mine) ? guest : context;
    const taken = new Set(room.picks.map((pick: { prospectId: string }) => pick.prospectId));
    const next = players.find(({ id }) => !taken.has(id))!;
    await ok(by.request, `/${code}/pick`, { overall: room.currentPick, prospectId: next.id });
  }

  await expect(page).toHaveURL(`/room/${code}/leaderboard`);
  await expect(page.getByRole('listitem').filter({ hasText: 'Ana' }).first()).toContainText(
    '(you)',
  );
  await expect(page.locator('astro-island')).toHaveCount(0);
  await page.getByText("Ana's picks and trades").click();
  await checkPage(page, 'room-leaderboard', project.name, true);
  await page.getByRole('link', { name: 'Bragging rights' }).click();
  await expect(page.getByText('Unlocks on draft night')).toBeVisible();

  await page.goto('/my-mocks');
  await expect(page.getByRole('link', { name: /Test room/ })).toContainText('Finished');
  await checkPage(page, 'my-mocks', project.name, true);
  expect(problems).toEqual([]);
  await guest.close();
});

test.describe('accounts', () => {
  test.skip(({ isMobile }) => isMobile, 'nothing here depends on the screen');
  test.skip(!mailUrl, 'needs the local mail catcher');

  test('a guest keeps their rooms when they add an email', async ({ page }) => {
    await page.goto('/rooms/new');
    await hydrated(page);
    await page.getByLabel('Room name').fill('Kept room');
    await page.getByLabel('Your name').fill('Cam');
    await page.getByRole('button', { name: 'Open the room' }).click();
    await expect(page).toHaveURL(/\/room\/[A-Z0-9]{6}$/);

    const email = `guest-${crypto.randomUUID()}@example.com`;
    await page.goto('/my-mocks');
    await expect(page.getByText('You are a guest')).toBeVisible();
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Email me a link' }).click();
    await expect(page.getByRole('status')).toContainText('Check your email');
    await page.goto(await emailedLink(page, email));
    await expect(page).toHaveURL('/my-mocks');
    await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
    await expect(page.getByRole('link', { name: /Kept room/ })).toBeVisible();

    // Another guest cannot take that address, but is offered a way in to it.
    await page.context().clearCookies();
    await page.goto('/rooms/new');
    await hydrated(page);
    await page.getByLabel('Room name').fill('Left behind');
    await page.getByLabel('Your name').fill('Cam');
    await page.getByRole('button', { name: 'Open the room' }).click();
    await expect(page).toHaveURL(/\/room\/[A-Z0-9]{6}$/);
    await page.goto('/my-mocks');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Email me a link' }).click();
    await expect(page.getByRole('status')).toContainText('already has an account');
    await page.getByLabel('Email').fill(email);
    await page.getByRole('button', { name: 'Sign in to that account' }).click();
    await expect(page.getByRole('status')).toContainText('Check your email');
    await page.goto(await emailedLink(page, email));
    await expect(page.getByRole('link', { name: /Kept room/ })).toBeVisible();
  });
});
