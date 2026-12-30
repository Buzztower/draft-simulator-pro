import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Signed-in checks need a disposable local Supabase, seeded by scripts/pipeline, whose URL
 * and key the site was built with. See "Admin tests" in the README. The rest always runs.
 */
const url = process.env.PUBLIC_SUPABASE_URL;
const publishableKey = process.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const mailUrl = process.env.E2E_MAIL_URL;
const local = !!url && /127\.0\.0\.1|localhost/.test(url) && !!publishableKey && !!secretKey;

const ENDPOINTS = [
  ['GET', 'draft-order'],
  ['POST', 'traded-picks'],
  ['DELETE', 'traded-picks'],
  ['POST', 'compensatory-picks'],
  ['DELETE', 'compensatory-picks'],
  ['PATCH', 'teams/DET'],
  ['GET', 'prospects'],
  ['POST', 'prospects/move'],
  ['POST', 'prospects/import'],
  ['PATCH', 'prospects/00000000-0000-4000-8000-000000000000'],
] as const;
const PAGES = ['/admin', '/admin/teams', '/admin/board'];

for (const path of PAGES) {
  test(`${path} answers 401 when signed out`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(401);
    expect(response?.headers()['cache-control']).toContain('no-store');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      /Admin (sign-in|is not set up)/,
    );
    await expect(page.locator('astro-island')).toHaveCount(0);
  });
}

test('every admin endpoint answers 401 when signed out', async ({ request }) => {
  for (const [method, path] of ENDPOINTS) {
    const response = await request.fetch(`/api/admin/${path}`, { method, data: {} });
    expect(response.status(), `${method} ${path}`).toBe(401);
  }
});

/** Clicks before the island loads are lost, which shows up when the machine is busy. */
const hydrated = (page: Page) =>
  page.waitForFunction(() => !document.querySelector('astro-island[ssr]'));

test.describe('signed in', () => {
  test.skip(!local, 'needs a local Supabase');
  test.describe.configure({ mode: 'serial' });

  const service = () => createClient(url!, secretKey!, { auth: { persistSession: false } });

  /** Makes a fresh account and puts its session cookies in the browser. */
  async function signIn(page: Page, baseURL: string, isAdmin: boolean) {
    const email = `e2e-${crypto.randomUUID()}@example.com`;
    const password = crypto.randomUUID();
    const { data, error } = await service().auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    if (isAdmin) {
      const update = service().from('user_profiles').update({ is_admin: true });
      const { error: failed } = await update.eq('id', data.user.id);
      if (failed) throw failed;
    }
    const cookies: { name: string; value: string }[] = [];
    const client = createServerClient(url!, publishableKey!, {
      cookies: { getAll: () => [], setAll: (all) => void cookies.push(...all) },
    });
    const signedIn = await client.auth.signInWithPassword({ email, password });
    if (signedIn.error) throw signedIn.error;
    await page
      .context()
      .addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL })));
  }

  function watchConsole(page: Page) {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text());
    });
    page.on('pageerror', (error) => problems.push(error.message));
    return problems;
  }

  test('a normal account gets 403 everywhere', async ({ page, baseURL }) => {
    await signIn(page, baseURL!, false);
    for (const path of PAGES) expect((await page.goto(path))?.status()).toBe(403);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admins only');
    for (const [method, path] of ENDPOINTS) {
      const response = await page.request.fetch(`/api/admin/${path}`, { method, data: {} });
      expect(response.status(), `${method} ${path}`).toBe(403);
    }
  });

  test('pages look right and pass accessibility checks', async ({ page, baseURL }, testInfo) => {
    await signIn(page, baseURL!, true);
    const problems = watchConsole(page);
    for (const [path, name] of [
      ['/admin', 'admin-order'],
      ['/admin/teams', 'admin-teams'],
      ['/admin/board', 'admin-board'],
    ] as const) {
      expect((await page.goto(path))?.status()).toBe(200);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, path).toBe(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${path} ${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
      await page.screenshot({ path: `screenshots/${name}-${testInfo.project.name}.png` });
    }
    expect(problems).toEqual([]);
  });

  test.describe('changes', () => {
    test.skip(({ isMobile }) => isMobile, 'one browser is enough to change shared data');

    test('the emailed link signs in', async ({ page, request }) => {
      test.skip(!mailUrl, 'needs the local mail catcher');
      const email = `link-${crypto.randomUUID()}@example.com`;
      await page.goto('/admin');
      await page.getByLabel('Email').fill(email);
      await page.getByRole('button', { name: 'Email me a link' }).click();
      await expect(page.getByRole('status')).toContainText('Check your email');
      const search = await request.get(`${mailUrl}/api/v1/search?query=to:${email}`);
      const [{ ID }] = (await search.json()).messages;
      const mail = await (await request.get(`${mailUrl}/api/v1/message/${ID}`)).json();
      await page.goto(/https?:\/\/\S+verify\S+/.exec(mail.Text)![0].replace(/[)\]]$/, ''));
      await expect(page).toHaveURL('/admin');
      await expect(page.getByText(`You are signed in as ${email}`)).toBeVisible();
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin sign-in');
    });

    test('a trade changes the draft order', async ({ page, baseURL }) => {
      await signIn(page, baseURL!, true);
      await page.goto('/admin');
      await hydrated(page);
      await page.getByRole('button', { name: 'Round 2' }).click();
      const order = page.getByRole('region', { name: '2027 order' });
      await expect(order.getByText('From BUF')).toHaveCount(0);

      const form = page.getByRole('form', { name: 'Add a trade' });
      await form.getByLabel('Round').selectOption('2');
      await form.getByLabel('Original team').selectOption('BUF');
      await form.getByLabel('Owned by').selectOption('NYJ');
      await form.getByRole('button', { name: 'Add trade' }).click();
      await expect(page.getByText('Trade saved. Draft order updated.')).toBeVisible();
      await expect(order.getByText('From BUF')).toBeVisible();

      await form.getByLabel('Round').selectOption('2');
      await form.getByLabel('Original team').selectOption('BUF');
      await form.getByLabel('Owned by').selectOption('MIA');
      await form.getByRole('button', { name: 'Add trade' }).click();
      await expect(page.getByText("BUF's round 2 pick is already listed")).toBeVisible();

      await page.getByRole('button', { name: 'Remove BUF round 2' }).click();
      await page.getByRole('button', { name: 'Really remove BUF round 2' }).click();
      await expect(page.getByText('Trade removed.')).toBeVisible();
      await expect(order.getByText('From BUF')).toHaveCount(0);
    });

    test('a compensatory pick joins the end of its round', async ({ page, baseURL }) => {
      await signIn(page, baseURL!, true);
      await page.goto('/admin');
      await hydrated(page);
      await page.getByRole('button', { name: 'Round 4', exact: true }).click();
      const form = page.getByRole('form', { name: 'Add a compensatory pick' });
      await form.getByLabel('Round').selectOption('4');
      await form.getByLabel('Awarded to').selectOption('SF');
      await form.getByRole('button', { name: 'Add pick' }).click();
      await expect(page.getByText('Extra pick saved.')).toBeVisible();
      const order = page.getByRole('region', { name: '2027 order' });
      await expect(order.getByRole('listitem')).toHaveCount(33);
      await expect(order.getByRole('listitem').last()).toContainText('Extra pick');
      await page.getByRole('button', { name: 'Remove SF round 4 place 1' }).click();
      await page.getByRole('button', { name: 'Really remove SF round 4 place 1' }).click();
      await expect(order.getByRole('listitem')).toHaveCount(32);
    });

    test('cap space and needs are kept', async ({ page, baseURL }) => {
      await signIn(page, baseURL!, true);
      await page.goto('/admin/teams');
      await hydrated(page);
      const row = page.getByRole('listitem').filter({ hasText: 'Detroit Lions' });
      const cap = row.getByLabel('Cap $M');
      const need = row.getByLabel('Lions QB');
      const before = await need.inputValue();
      await cap.fill('41.5');
      await cap.press('Enter');
      await expect(row.getByRole('status')).toHaveText('Saved');
      await need.selectOption(before === '4' ? '3' : '4');
      await expect(row.getByRole('status')).toHaveText('Saved');
      await expect(need).toBeEnabled();
      await page.reload();
      await expect(cap).toHaveValue('41.5');
      await expect(need).toHaveValue(before === '4' ? '3' : '4');
      await cap.fill('lots');
      await expect(cap).toHaveAttribute('aria-invalid', 'true');
      const undo = service().from('teams').update({ cap_space_m: null });
      await undo.eq('code', 'DET');
      await need.selectOption(before);
      await expect(row.getByRole('status')).toHaveText('Saved');
    });

    test('the board can be imported, searched, reordered and edited', async ({ page, baseURL }) => {
      await signIn(page, baseURL!, true);
      await page.goto('/admin/board');
      await hydrated(page);
      await page.getByRole('button', { name: 'Import CSV' }).click();
      const form = page.getByRole('form', { name: 'Import a board' });
      await form.getByLabel('Or paste it here').fill('rank,name,position,school\n1,E2E One,ZZ,U');
      if (await form.getByLabel('Remove the placeholder rows').count())
        await form.getByLabel('Remove the placeholder rows').uncheck();
      await form.getByRole('button', { name: 'Import board' }).click();
      await expect(page.getByText('Line 2: position "ZZ" is not one we use')).toBeVisible();
      await form
        .getByLabel('Or paste it here')
        .fill('rank,name,position,school\n1,E2E One,QB,Test U\n2,E2E Two,DE,Test U');
      await form.getByRole('button', { name: 'Import board' }).click();
      await expect(page.getByText('2 prospects imported.')).toBeVisible();

      await page.getByLabel('Search').fill('e2e');
      const rows = page.locator('#main li').filter({ hasText: 'E2E' });
      await expect(rows).toHaveCount(2);
      await page.getByRole('button', { name: 'Move E2E Two up' }).click();
      await expect(page.getByText('E2E Two is now number 1.')).toBeVisible();
      await expect(rows.first()).toContainText('E2E Two');
      await page.getByLabel('Rank of E2E Two').fill('40');
      await page.getByLabel('Rank of E2E Two').press('Enter');
      await expect(page.getByText('E2E Two is now number 40.')).toBeVisible();
      await expect(page.getByLabel('Rank of E2E Two')).toHaveValue('40');

      await page.getByRole('button', { name: 'Edit E2E One' }).click();
      await page.getByLabel('Scouting blurb').fill('Accurate on the move.');
      await page.getByRole('button', { name: 'Save prospect' }).click();
      await expect(page.getByText('E2E One saved.')).toBeVisible();
      await expect(rows.first()).toContainText('Accurate on the move.');
      await page.getByRole('button', { name: 'Edit E2E One' }).click();
      await page.getByRole('button', { name: 'Hide from board' }).click();
      await expect(page.getByText('E2E One is hidden from the board.')).toBeVisible();
      await expect(page.getByLabel('Rank of E2E Two')).toHaveValue('39');

      await service().from('prospects').delete().like('full_name', 'E2E %');
      await service().rpc('renumber_board', { p_year: 2027 });
    });
  });
});
