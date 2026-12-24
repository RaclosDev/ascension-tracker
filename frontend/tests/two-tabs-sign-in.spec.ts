import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { setupAuthMocks } from './helpers/auth';

const tokenOf = (account: string) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(
    JSON.stringify({
      sub: account,
      email: `${account}@example.com`,
      name: account,
      exp: 9999999999,
    }),
  ).toString('base64url')}.signature`;

/** Two tabs over one server: a session per cookie, and what each request was signed with. */
async function twoTabs(context: BrowserContext) {
  const server = { session: 'uno' as string | null, signedWith: [] as string[] };
  const tabs = [await context.newPage(), await context.newPage()];
  for (const tab of tabs) {
    await setupAuthMocks(tab);
    await tab.route('**/api/auth/refresh**', (route) =>
      server.session
        ? route.fulfill({ json: { token: tokenOf(server.session) } })
        : route.fulfill({ status: 401, json: { error: 'x' } }),
    );
    await tab.route('**/api/auth/logout**', (route) => {
      server.session = null;
      return route.fulfill({ json: {} });
    });
    await tab.route('**/api/auth/password/login', (route) => {
      server.session = (route.request().postDataJSON() as { email: string }).email.split('@')[0];
      return route.fulfill({ json: { token: tokenOf(server.session) } });
    });
    await tab.route('**/api/account/email', (route) => {
      server.signedWith.push(route.request().headers().authorization?.slice(7) ?? '');
      return route.fulfill({ json: { verified: true, notice: null, hasPassword: true } });
    });
    await tab.goto('/settings?section=data');
    await expect(tab.getByText('uno@example.com')).toBeVisible();
  }
  return { server, tabs };
}

const signIn = async (tab: Page, account: string) => {
  await tab.goto('/login');
  await tab.getByRole('textbox', { name: 'Email' }).fill(`${account}@example.com`);
  await tab.getByLabel('Contraseña', { exact: true }).fill('una clave larga');
  await tab.getByRole('button', { name: 'Continuar', exact: true }).click();
};

const signOut = {
  'Cerrar sesión': (tab: Page) =>
    tab.locator('.sidebar').getByRole('button', { name: 'Cerrar sesión', exact: true }).click(),
  'Cerrar en todos los dispositivos': async (tab: Page) => {
    await tab.getByRole('button', { name: 'Cerrar en todos los dispositivos' }).click();
    await tab.getByRole('button', { name: 'Cerrar en todos', exact: true }).click();
  },
};

for (const [how, leave] of Object.entries(signOut))
  for (const account of ['uno', 'dos'])
    for (const from of ['la misma pestaña', 'la otra'])
      test(`«${how}» con dos pestañas y entrar como ${account} desde ${from}`, async ({
        context,
      }) => {
        const { server, tabs } = await twoTabs(context);
        await leave(tabs[0]);
        for (const tab of tabs) await expect(tab).toHaveURL(/:\d+\/$/);
        server.signedWith.length = 0;

        const [first, second] = from === 'la otra' ? [tabs[1], tabs[0]] : tabs;
        await signIn(first, account);
        await expect(first).toHaveURL(/\/dashboard$/);
        // The other one comes in with the new session, never with the token it had.
        await expect(second).toHaveURL(/\/dashboard$/);
        for (const tab of [second, first]) {
          await tab.goto('/settings?section=data');
          await expect(tab.getByText(`${account}@example.com`)).toBeVisible();
        }
        expect(new Set(server.signedWith)).toEqual(new Set([tokenOf(account)]));
        expect(
          await first.evaluate(() => localStorage.getItem('ascension_logout_pending')),
        ).toBeNull();

        // And closing it again closes both.
        await signOut['Cerrar sesión'](first);
        for (const tab of tabs) await expect(tab).toHaveURL(/:\d+\/$/);
      });

test('a tab that hears late of the logout does not throw out who has signed in since', async ({
  context,
}) => {
  const { tabs } = await twoTabs(context);
  await signOut['Cerrar sesión'](tabs[0]);
  await expect(tabs[1]).toHaveURL(/:\d+\/$/);
  await signIn(tabs[0], 'dos');
  await expect(tabs[0]).toHaveURL(/\/dashboard$/);
  await tabs[1].evaluate(() =>
    window.dispatchEvent(new CustomEvent('auth_failed', { detail: { reason: 'logout' } })),
  );
  await tabs[0].waitForTimeout(500);
  await expect(tabs[0]).toHaveURL(/\/dashboard$/);
  expect(await tabs[0].evaluate(() => localStorage.getItem('ascension_logout_pending'))).toBeNull();
});
