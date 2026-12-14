import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Every screen of the app, opened cold (a fresh page, nothing cached), with each of its sections
 * pressed, must paint without a crash. The demo (/demo, /demo/entrenador) has the whole app with
 * its data in memory, so no screen depends on what the other specs happen to mock.
 *
 * Why cold: the React #301 loop in Exercises only showed while its queries were still loading,
 * and the other specs always reached that tab with the cache already warm. So the sections that
 * are links (settings, the athlete's file) are each opened in a page of their own, and the ones
 * that are buttons (segmented controls, tabs) are pressed in the page that has just loaded.
 */

const ATHLETE = [
  'dashboard',
  'tracking',
  'tracking/pasos',
  'tracking/peso',
  'nutrition',
  'workout',
  'utilities',
  'settings',
  'pagina-que-no-existe',
];

const LUCIA = 'entrenador/atletas/tour-lucia';
const COACH = [
  'entrenador',
  'entrenador/guia',
  'entrenador/atletas',
  'entrenador/revisiones',
  'entrenador/planificacion',
  'entrenador/ajustes',
  'entrenador/programas',
  'entrenador/programas/tour-program',
  'entrenador/recetas',
  'entrenador/pautas',
  'entrenador/plan',
  LUCIA,
  `${LUCIA}/registro`,
  `${LUCIA}/entrenos`,
  `${LUCIA}/comidas`,
  `${LUCIA}/pasos`,
  `${LUCIA}/peso`,
  `${LUCIA}/programas/tour-assignment/adaptar`,
  // The other example athletes are each in a different state (new, late, paused...).
  ...['mateo', 'carla', 'hugo', 'nuria', 'pablo', 'elena', 'sergio'].map(
    (name) => `entrenador/atletas/tour-${name}`,
  ),
];

/** Sections that are buttons: pressed in place. */
const SECTION_BUTTONS = '.segmented button:visible, [role="tab"]:visible';
/** Sections that are links (settings, coach settings, the athlete's file): opened cold. */
const SECTION_LINKS = 'main nav a[href^="/demo/"], .athlete-shell nav a[href^="/demo/"]';

const DEVICES = {
  movil: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  escritorio: { viewport: { width: 1440, height: 900 } },
};
type Device = keyof typeof DEVICES;

/** Each demo answer takes this long, as on a slow phone: sections are pressed before it is up. */
const LATENCY = 1200;

/** Console noise that is not a failure: the accessibility checker of the dev build. */
const IGNORED = [/Fix any of the following/, /Fix all of the following/];

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (!IGNORED.some((pattern) => pattern.test(text))) errors.push(`console: ${text}`);
  });
  return errors;
}

async function expectNoCrash(page: Page, errors: string[], where: string) {
  await expect(
    page.getByRole('heading', { name: /^Algo salió mal/ }),
    `${where}: pantalla de error`,
  ).toHaveCount(0);
  expect(errors, `${where}: errores`).toEqual([]);
}

async function openCold(browser: Browser, device: Device, url: string) {
  const page = await browser.newPage(DEVICES[device]);
  await page.addInitScript((ms) => {
    (globalThis as { __ascensionDemoLatency?: number }).__ascensionDemoLatency = ms;
  }, LATENCY);
  const errors = watchErrors(page);
  await page.goto(url);
  await expect(page.locator('main, [role="main"]').first()).toBeVisible();
  return { page, errors };
}

const sectionNames = (page: Page) =>
  page
    .locator(SECTION_BUTTONS)
    .evaluateAll((nodes) =>
      nodes.map((node) => (node.getAttribute('aria-label') || node.textContent || '').trim()),
    );

/** Presses the section called `name`, then checks while its answers load and once they are in. */
async function press(page: Page, errors: string[], name: string, where: string) {
  const index = (await sectionNames(page)).indexOf(name);
  await page.locator(SECTION_BUTTONS).nth(index).click();
  await page.waitForTimeout(250);
  await expectNoCrash(page, errors, `${where} (cargando)`);
}

/**
 * Opens `url` cold and lets it load; then, for each of its section buttons, opens it cold again and
 * presses that section as soon as it shows, while the screen's own answers are still on their way
 * (the Exercises loop only broke then), plus the sections that section brings. Returns the
 * screen's section links.
 */
async function visit(browser: Browser, device: Device, url: string, seen: string[]) {
  const first = await openCold(browser, device, url);
  let sections: string[];
  let links: string[];
  try {
    await first.page.waitForTimeout(250);
    await expectNoCrash(first.page, first.errors, `${url} (cargando)`);
    await first.page.waitForTimeout(LATENCY + 500);
    await expectNoCrash(first.page, first.errors, url);
    sections = [...new Set((await sectionNames(first.page)).filter(Boolean))];
    links = await first.page
      .locator(SECTION_LINKS)
      .evaluateAll((nodes) => nodes.map((link) => link.getAttribute('href') ?? ''));
  } finally {
    await first.page.close();
  }

  const pressed: string[] = [];
  for (const section of sections) {
    const { page, errors } = await openCold(browser, device, url);
    try {
      const where = `${url} → ${section}`;
      await expect(page.locator(SECTION_BUTTONS).first()).toBeVisible();
      if (!(await sectionNames(page)).includes(section)) continue;
      await press(page, errors, section, where);
      pressed.push(section);
      // The sections this one brings (Basics / All / Custom inside Exercises...), pressed at once.
      for (const inner of await sectionNames(page)) {
        if (!inner || sections.includes(inner)) continue;
        await press(page, errors, inner, `${where} → ${inner}`);
        pressed.push(`${section} → ${inner}`);
      }
      await page.waitForTimeout(LATENCY + 500);
      await expectNoCrash(page, errors, where);
    } finally {
      await page.close();
    }
  }
  seen.push(`${url} [${pressed.join(' · ')}]`);
  return links;
}

async function sweep(browser: Browser, device: Device, path: string) {
  const seen: string[] = [];
  const start = `/demo/${path}`;
  const links = await visit(browser, device, start, seen);
  const done = new Set([start]);
  for (const href of links) {
    if (!href || done.has(href) || /\/entrenador\/atletas\/?$/.test(href)) continue;
    done.add(href);
    await visit(browser, device, href, seen);
  }
  test.info().annotations.push({ type: 'recorrido', description: seen.join('\n') });
}

test.describe.configure({ timeout: 300_000 });

// The athlete's app is used on the phone, the coach's on the computer; each is swept on both.
for (const device of Object.keys(DEVICES) as Device[]) {
  for (const path of ATHLETE) {
    test(`${device} · atleta: ${path}`, async ({ browser }) => sweep(browser, device, path));
  }
  for (const path of COACH) {
    test(`${device} · entrenador: ${path}`, async ({ browser }) => sweep(browser, device, path));
  }
}
