import { test, expect, type Page } from '@playwright/test';
import { setupAuthMocks } from './helpers/auth';
import { COACH_TOUR_STEPS, tourSteps } from '../src/components/coach/tour/steps';

async function setupNewCoach(page: Page) {
  await setupAuthMocks(page, { showCoachTour: true });
  // The tour searches the real catalogue, as a coach would.
  await page.unroute('**/exercises.json**');
  await page.unroute('**/exercises-base.json**');
  // A new coach has not said what they do yet: the first visit asks it.
  const settings = {
    displayName: 'Coach',
    presentation: '',
    showAccountPhoto: false,
    services: { training: true, nutrition: true, progress: true },
    prefill: true,
    review: { day: 1, time: '09:00', timeZone: 'Europe/Madrid', paused: false },
    version: 0,
    specialty: null,
  };
  await page.route('**/api/coach/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/coach/settings'))
      return route.fulfill({
        json:
          route.request().method() === 'PUT'
            ? { ...(route.request().postDataJSON() as object), version: 1 }
            : settings,
      });
    return route.fulfill({ json: path.endsWith('/profile') ? { coach: true } : [] });
  });
  await page.route('**/api/passkeys', (route) => route.fulfill({ json: [] }));
}

const overlay = (page: Page) => page.locator('.coach-tour-overlay');
const isTask = (step: (typeof COACH_TOUR_STEPS)[number]) =>
  !!(step.until || step.untilPath || step.watch);
/** The step is on screen and has found what it points at. */
async function stepReady(page: Page, title: string) {
  await expect(page.locator('#coach-tour-title')).toHaveText(title, { timeout: 20000 });
  await expect(overlay(page)).toHaveAttribute('data-phase', /^(ready|already)$/, {
    timeout: 20000,
  });
}

test('a coach does the whole tour with their own clicks on the real screens', async ({
  page,
}, testInfo) => {
  test.setTimeout(240000);
  const viewport = { width: 1440, height: 900 };
  await page.setViewportSize(viewport);
  await setupNewCoach(page);
  const writes: string[] = [];
  const escapedCoachReads: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    if (
      /\/api\//.test(request.url()) &&
      !['GET', 'HEAD'].includes(request.method()) &&
      !request.url().includes('/auth/')
    )
      writes.push(request.url());
    if (/\/api\/coach\//.test(request.url()) && request.frame().parentFrame())
      escapedCoachReads.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/entrenador');
  await page.getByRole('button', { name: 'De todo un poco', exact: true }).click();
  await page.getByRole('button', { name: 'Ver el recorrido', exact: true }).click();
  await expect(page).toHaveURL(/\/guia\/recorrido$/);
  // Saving the specialty is the coach's own choice; from here on nothing leaves the demo.
  writes.length = 0;
  for (const [index, step] of COACH_TOUR_STEPS.entries()) {
    await test.step(`${index + 1}. ${step.title}`, async () => {
      await stepReady(page, step.title);
      // Let the card glide to its place before measuring it.
      await page.waitForTimeout(350);
      const card = (await page.locator('.coach-tour-card').boundingBox())!;
      expect(card.x).toBeGreaterThanOrEqual(0);
      expect(card.y).toBeGreaterThanOrEqual(0);
      expect(card.x + card.width).toBeLessThanOrEqual(viewport.width);
      expect(card.y + card.height).toBeLessThanOrEqual(viewport.height);
      const ring = step.target ? await page.locator('.coach-tour-ring').boundingBox() : null;
      if (['home', 'set-load', 'publish-confirm', 'checkin-reply'].includes(step.id))
        await page.screenshot({ path: testInfo.outputPath(`tour-${step.id}.png`) });
      if (index === COACH_TOUR_STEPS.length - 1) return;
      const phase = await overlay(page).getAttribute('data-phase');
      if (!isTask(step) || phase === 'already') {
        await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
        return;
      }
      // What the step asks for is never under the card: the coach can reach it.
      expect(ring).not.toBeNull();
      const x = ring!.x + ring!.width / 2;
      const y = ring!.y + ring!.height / 2;
      expect(
        x < card.x || x > card.x + card.width || y < card.y || y > card.y + card.height,
        `the card covers what «${step.title}» asks to press`,
      ).toBe(true);
      await page.mouse.click(x, y);
      if (step.fill !== undefined) {
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.type(step.fill);
      }
    });
  }
  await page.getByRole('button', { name: 'Terminar tour', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Tour del entrenador', exact: true }),
  ).toBeVisible();
  // The coach's own account is as it was: no athletes, nothing published.
  await page.goto('/entrenador');
  await expect(page.getByRole('heading', { name: 'Empieza por una invitación' })).toBeVisible();
  expect(writes).toEqual([]);
  expect(escapedCoachReads).toEqual([]);
  expect(errors).toEqual([]);
});

test('jump to a chapter, let the guide do a step, leave and come back where it was', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await setupNewCoach(page);
  await page.goto('/entrenador');
  await page.getByRole('dialog').getByRole('button', { name: 'Ahora no', exact: true }).click();
  await page.goto('/entrenador/guia');
  await page.getByRole('button', { name: 'Repetir tour desde el principio' }).click();
  await stepReady(page, COACH_TOUR_STEPS[0].title);

  // The index opens any chapter: the example account is put where that chapter starts.
  await page.getByRole('button', { name: 'Capítulos del tour' }).click();
  await page
    .getByRole('navigation', { name: 'Capítulos del tour' })
    .getByRole('button', { name: /Publicar/ })
    .click();
  const publish = COACH_TOUR_STEPS.findIndex((step) => step.chapter === 'Publicar');
  await stepReady(page, COACH_TOUR_STEPS[publish].title);
  const frame = page.frames().find((item) => item.parentFrame())!;
  await expect(frame.locator('.wg-line').first()).toBeVisible();

  // «Hazlo por mí» does the step, and the guide moves on by itself.
  await page.getByRole('button', { name: 'Hazlo por mí', exact: true }).click();
  await stepReady(page, COACH_TOUR_STEPS[publish + 1].title);
  await expect(frame.getByLabel('Vista previa del bloque')).toBeVisible();

  // A reload starts the example account again and still lands on the same step.
  await page.reload();
  await stepReady(page, COACH_TOUR_STEPS[publish + 1].title);
  await page.getByRole('button', { name: 'Anterior', exact: true }).click();
  await stepReady(page, COACH_TOUR_STEPS[publish].title);

  // The card can be dragged out of the way and stays inside the window.
  await page.waitForTimeout(400);
  const head = page.locator('.coach-tour-head');
  const before = (await page.locator('.coach-tour-card').boundingBox())!;
  const grip = (await head.boundingBox())!;
  await page.mouse.move(grip.x + 60, grip.y + 8);
  await page.mouse.down();
  // Towards whichever side has room: where the card starts depends on the page behind it.
  const way = before.x > 400 ? -1 : 1;
  await page.mouse.move(grip.x + way * 240, grip.y + 300, { steps: 6 });
  await page.mouse.up();
  const after = (await page.locator('.coach-tour-card').boundingBox())!;
  expect((after.x - before.x) * way).toBeGreaterThan(100);
  expect(after.y + after.height).toBeLessThanOrEqual(900);

  await page.getByRole('button', { name: 'Cerrar tour' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tour del entrenador', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: `Continuar tour · paso ${publish + 1}` }).click();
  await stepReady(page, COACH_TOUR_STEPS[publish].title);
  await page.locator('#coach-tour-title').focus();
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('heading', { name: 'Tour del entrenador', exact: true }),
  ).toBeVisible();
});

test('on a phone the guide fits the screen and leaves out what is laid out for a desktop', async ({
  page,
}) => {
  test.setTimeout(90000);
  const viewport = { width: 390, height: 844 };
  await page.setViewportSize(viewport);
  await setupNewCoach(page);
  await page.goto('/entrenador');
  await page.getByRole('dialog').getByRole('button', { name: 'Ahora no', exact: true }).click();
  await page.goto('/entrenador/guia');
  await expect(page.getByText(/Mejor en un ordenador/)).toBeVisible();
  await page.getByRole('button', { name: 'Repetir tour desde el principio' }).click();
  for (const step of COACH_TOUR_STEPS.slice(0, 3)) {
    await stepReady(page, step.title);
    await page.waitForTimeout(350);
    const card = (await page.locator('.coach-tour-card').boundingBox())!;
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(viewport.width);
    expect(card.y + card.height).toBeLessThanOrEqual(viewport.height);
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  }
  // The menu is a bar at the bottom here: the step points at it and the card moves away.
  await stepReady(page, COACH_TOUR_STEPS[3].mobile!.title!);
  await page.waitForTimeout(350);
  const ring = (await page.locator('.coach-tour-ring').boundingBox())!;
  const card = (await page.locator('.coach-tour-card').boundingBox())!;
  expect(ring.y).toBeGreaterThan(viewport.height / 2);
  expect(card.y + card.height).toBeLessThanOrEqual(ring.y);
  await page.mouse.click(ring.x + ring.width / 2, ring.y + ring.height / 2);
  await stepReady(page, COACH_TOUR_STEPS[4].title);
});

test('on a phone a step opened directly points at what is drawn there', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  await setupNewCoach(page);
  await page.goto('/entrenador');
  await page.getByRole('dialog').getByRole('button', { name: 'Ahora no', exact: true }).click();
  await page.goto('/entrenador/guia');
  await page.getByRole('button', { name: 'Repetir tour desde el principio' }).click();
  const steps = tourSteps(undefined, true);
  await stepReady(page, steps[0].title);
  for (const id of ['roster-table', 'open-client', 'library-open']) {
    const index = steps.findIndex((step) => step.id === id);
    await page.evaluate((step) => {
      const key = Object.keys(localStorage).find((name) => name.includes(':coach-tour:'))!;
      localStorage.setItem(key, JSON.stringify({ status: 'started', step }));
    }, index);
    await page.reload();
    await stepReady(page, steps[index].title);
    // The screen behind can still settle, and close the sheet the step had opened.
    await page.waitForTimeout(2000);
    const frame = page.frames().find((item) => item.parentFrame())!;
    const target = frame.locator(steps[index].target!).filter({ visible: true }).last();
    const box = (await target.boundingBox())!;
    const ring = (await page.locator('.coach-tour-ring').boundingBox())!;
    expect(Math.abs(ring.x + ring.width / 2 - box.x - box.width / 2)).toBeLessThan(12);
    if (id !== 'roster-table') expect(Math.abs(ring.y - box.y)).toBeLessThan(16);
  }
});

test('a visitor without an account does the tour from the public demo', async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/demo/entrenador/guia');
  await page.getByRole('button', { name: /Completo/ }).click();
  const steps = COACH_TOUR_STEPS;
  for (const [index, step] of steps.entries()) {
    await stepReady(page, step.title);
    if (index === steps.length - 1) break;
    const auto = page.getByRole('button', { name: 'Hazlo por mí', exact: true });
    if (isTask(step) && (await overlay(page).getAttribute('data-phase')) === 'ready')
      await auto.click();
    else await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Cerrar tour' }).click();
  await expect(page).toHaveURL(/\/demo\/entrenador\/guia$/);
});
