import AxeBuilder from '@axe-core/playwright';
import { expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { service, signIn } from './session';

export function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  return problems;
}

export async function checkPage(page: Page, name: string, project: string, fullPage = false) {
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

export async function send(request: APIRequestContext, path: string, data: object = {}) {
  const response = await request.post(`/api/rooms${path}`, { data });
  return { status: response.status(), body: await response.json() };
}

export async function ok(request: APIRequestContext, path: string, data: object = {}) {
  const { status, body } = await send(request, path, data);
  expect(status, `${path}: ${JSON.stringify(body)}`).toBe(200);
  return body;
}

/** The first teams to pick in the 2027 order. */
export async function draftOrder() {
  const { data: slots } = await service()
    .from('draft_order_slots')
    .select('current_team')
    .eq('season', 2027)
    .order('overall_pick')
    .limit(32);
  return slots!.map((s) => s.current_team as string);
}

export async function readRoom(code: string) {
  const { data } = await service().rpc('load_room', { p_code: code });
  return data;
}

/** Two people in a room that has started. The first runs pick 1 and the second pick 2. */
export async function startedRoom(
  host: BrowserContext,
  guest: BrowserContext,
  baseURL: string,
  settings: { name?: string; mode?: string; timerSec?: number; rounds?: number } = {},
  /** How many of the first picks the two run, taking turns. Each must be a different team. */
  picks = 2,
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
  if (picks === 2) {
    await ok(host.request, `/${code}/claim`, { team: first, claimed: true });
    await ok(guest.request, `/${code}/claim`, { team: second, claimed: true });
  } else {
    for (const [index, team] of order.slice(0, picks).entries()) {
      const { request } = index % 2 ? guest : host;
      await ok(request, `/${code}/claim`, { team, claimed: true });
    }
  }
  await ok(host.request, `/${code}/start`);
  // The room keeps its own copy of the board. The admin tests change the shared one meanwhile.
  const { prospects } = (await readRoom(code)).board;
  const players = prospects as { id: string }[];
  return { code: code as string, first, second, order, players };
}

/** Two people make every pick they own, each taking the best player left. CPU teams go at once. */
export async function finishRoom(code: string, host: BrowserContext, guest: BrowserContext) {
  let room = await readRoom(code);
  for (; room.status === 'active'; room = await readRoom(code)) {
    const team = room.board.slots[room.currentPick - 1].team;
    const ben = room.members.find((m: { name: string }) => m.name === 'Ben');
    const by = ben.teams.includes(team) ? guest : host;
    const taken = new Set(room.picks.map((pick: { prospectId: string }) => pick.prospectId));
    const next = room.board.prospects.find(({ id }: { id: string }) => !taken.has(id));
    await ok(by.request, `/${code}/pick`, { overall: room.currentPick, prospectId: next.id });
  }
  return room;
}
