// Capturas móviles del README sacadas de la demo pública (https://ascension.raclos.es/demo):
// la app real con sus datos ficticios y las fotos de stock de sus atletas. No hace falta backend.
// Uso, desde la raíz (con las dependencias de frontend/ instaladas):
//      node docs/screenshots/capture.mjs [origen] [captura ...]
// El origen por defecto es la demo de producción; vale cualquier despliegue, también Vite en local.
// Con CAPTURE_PLAY=1 hace las capturas de la ficha de Google Play: 1080×1920 (9:16), en
// android/store/screenshots/.
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../frontend/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const [origin = 'https://ascension.raclos.es', ...only] = process.argv.slice(2);
const play = process.env.CAPTURE_PLAY === '1';
const output = fileURLToPath(new URL(play ? '../../android/store/screenshots/' : './', import.meta.url));

// README: 402 × 874 px CSS a 3× (1206 × 2622), reducidas a 804 × 1748. Play: 405 × 720 a 1080 × 1920.
const VIEWPORT = play ? { width: 405, height: 720 } : { width: 402, height: 874 };
const SCALE = play ? 1080 / 405 : 3;
const OUT = { width: 804, height: 1748 };

const SHOTS = play
  ? [
      ['01-inicio', 'athlete', '/demo/dashboard'],
      ['02-entreno-en-curso', 'athlete', 'workout'],
      ['03-nutricion', 'athlete', '/demo/nutrition'],
      ['04-progreso-entreno', 'athlete', '/demo/workout'],
      ['05-seguimiento', 'athlete', '/demo/tracking'],
      ['06-entrenador-inicio', 'coach', '/demo/entrenador'],
      ['07-entrenador-atletas', 'coach', 'clients'],
      ['08-entrenador-seguimiento', 'coach', '/demo/entrenador/atletas/tour-lucia?seccion=revisiones'],
    ]
  : [
      ['landing', 'guest', '/'],
      ['dashboard', 'athlete', '/demo/dashboard'],
      ['workout', 'athlete', 'workout'],
      ['nutrition', 'athlete', '/demo/nutrition'],
      ['training', 'athlete', '/demo/workout'],
      ['tracking', 'athlete', '/demo/tracking'],
      ['coach', 'coach', '/demo/entrenador'],
      ['coach-clients', 'coach', 'clients'],
      ['coach-review', 'coach', '/demo/entrenador/atletas/tour-lucia?seccion=revisiones'],
      ['coach-nutrition', 'coach', '/demo/entrenador/atletas/tour-lucia?seccion=pauta'],
    ];

const browser = await chromium.launch();
const failures = [];

// Esperas acotadas: la red de la demo nunca queda del todo quieta (fotos, GIF de ejercicios).
const settle = async (page, extra = 1200) => {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]));
  await page
    .waitForFunction(() => !document.querySelector('[aria-busy="true"], .skeleton, [class*="skeleton"]'), null, { timeout: 10_000 })
    .catch(() => failures.push(`${page.url()}: sigue cargando`));
  await page
    .waitForFunction(
      () => [...document.images].every((img) => img.getBoundingClientRect().height === 0 || (img.complete && img.naturalWidth > 0)),
      null,
      { timeout: 15_000 },
    )
    .catch(() => failures.push(`${page.url()}: imágenes sin cargar`));
  await page.waitForTimeout(extra);
};

const open = async (role) => {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    isMobile: true,
    hasTouch: true,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => failures.push(error.message));
  page.role = role;
  return page;
};

// La demo guarda las preferencias en memoria: cada carga empieza en modo claro.
const prepare = async (page) => {
  await settle(page, 300);
  if (page.role !== 'guest') {
    const toDark = page.getByRole('button', { name: 'Cambiar a modo oscuro' }).first();
    if (await toDark.isVisible().catch(() => false)) await toDark.click();
    // La franja «Modo demo» solo avisa de que los datos son ficticios.
    await page.addStyleTag({ content: '.demo-banner{display:none!important}' });
  }
  await settle(page);
};

const go = async (page, path) => {
  await page.goto(origin + path, { timeout: 30_000 });
  await prepare(page);
};

const flows = {
  // Entreno de empuje en curso desde una plantilla, con las dos primeras series hechas.
  async workout(page) {
    await page.clock.install();
    await go(page, '/demo/workout');
    await page.getByRole('button', { name: /^Empezar/ }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: /^Empuje/ }).first().click();
    const done = page.getByRole('button', { name: 'Completar serie' });
    await done.first().waitFor();
    await done.nth(0).click();
    await done.nth(0).click();
    // Dieciocho minutos de entreno: el descanso ya ha terminado.
    await page.clock.fastForward('18:00');
    await page.evaluate(() => scrollTo(0, 0));
    await settle(page);
  },
  // Lista de atletas con sus fotos, desde el buscador: las tarjetas por delante de los filtros.
  async clients(page) {
    await go(page, '/demo/entrenador/atletas');
    await page.getByPlaceholder('Buscar por nombre').evaluate((el) => {
      el.style.scrollMarginTop = '12px';
      el.scrollIntoView({ block: 'start' });
    });
    await settle(page, 800);
  },
};

const pages = {};
try {
  for (const [name, role, target] of SHOTS) {
    if (only.length && !only.includes(name)) continue;
    // Cada flujo con estado (un entreno a medias) va en su propio contexto.
    const flow = flows[target];
    const page = flow ? await open(role) : (pages[role] ??= await open(role));
    if (flow) await flow(page);
    else await go(page, target);
    if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))) {
      failures.push(`${name}: desborda en horizontal`);
    }
    const shot = await page.screenshot({ animations: 'disabled' });
    if (flow) await page.context().close();
    if (play) {
      await writeFile(`${output}/${name}.png`, shot);
    } else {
      // Se reduce a 2× para que los PNG del repositorio no pesen tanto.
      const resize = await browser.newPage({ viewport: OUT, deviceScaleFactor: 1 });
      await resize.setContent(
        `<style>body{margin:0}img{display:block;width:${OUT.width}px;height:${OUT.height}px}</style><img src="data:image/png;base64,${shot.toString('base64')}">`,
      );
      await resize.locator('img').evaluate((img) => img.decode());
      await resize.screenshot({ path: `${output}/${name}.png` });
      await resize.close();
    }
    console.log(`✓ ${name}.png`);
  }
} finally {
  await browser.close();
  if (failures.length) {
    console.error('Avisos:\n' + [...new Set(failures)].join('\n'));
    process.exitCode = 1;
  }
}
