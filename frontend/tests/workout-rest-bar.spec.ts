import { test, expect, type Page } from '@playwright/test';
import { setupAuthMocks } from './helpers/auth';

/** Where a capsule is and what it takes up, or nothing when it is not on screen. */
const place = (page: Page, selector: string) =>
  page.evaluate((css) => {
    const element = document.querySelector(css);
    if (!element || getComputedStyle(element).display === 'none') return null;
    const { left, bottom, width, height } = element.getBoundingClientRect();
    return {
      left,
      width,
      height,
      foot: window.innerHeight - bottom,
      corners: getComputedStyle(element).borderRadius,
    };
  }, selector);

for (const [width, height] of [
  [320, 640],
  [390, 844],
  [402, 874],
  [440, 956],
] as const) {
  test(`el descanso ocupa el sitio del menú a ${width} px, también con zona segura`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'La zona segura solo se simula en Chromium');
    await page.setViewportSize({ width, height });
    await setupAuthMocks(page);
    const device = await page.context().newCDPSession(page);
    const home = (bottom: number) =>
      device.send('Emulation.setSafeAreaInsetsOverride', { insets: { bottom } });
    await page.goto('/workout');
    const start = page.getByRole('button', { name: /empezar entrenamiento/i });
    await expect(start).toBeVisible({ timeout: 15000 });
    const menu = await place(page, '.mobile-bottom-nav');
    await home(34);
    const menuOverHome = await place(page, '.mobile-bottom-nav');
    expect(menuOverHome?.foot).toBe((menu?.foot ?? 0) + 34);

    await start.click();
    await page.locator('.picker-exercise-item').first().click();
    await page.getByRole('button', { name: /^a[ñn]adir$/i }).click();
    await page.getByRole('button', { name: 'Listo' }).click();
    await page.getByLabel('Peso de la serie 1').fill('60');
    await page.getByLabel('Repeticiones de la serie 1').fill('8');
    // While typing, it leaves with the menu: its place is for the steps over the keyboard.
    await page.getByRole('button', { name: 'Completar serie' }).first().click();
    await expect(page.locator('.rest-bar')).toBeVisible();
    expect(await place(page, '.rest-bar')).toEqual(menuOverHome);
    await home(0);
    expect(await place(page, '.rest-bar')).toEqual(menu);
    // Nothing in it is cut off.
    expect(
      await page
        .locator('.rest-bar')
        .evaluate((bar) =>
          [...bar.querySelectorAll('strong, button')].every(
            (part) =>
              part.scrollWidth <= part.clientWidth &&
              part.getBoundingClientRect().right <= bar.getBoundingClientRect().right,
          ),
        ),
    ).toBe(true);
    await page.getByLabel('Peso de la serie 2').click();
    await expect(page.locator('.rest-bar')).toBeHidden();
  });
}
