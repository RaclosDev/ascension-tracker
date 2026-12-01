// Genera los gráficos de la ficha de Google Play a partir del logo y de las capturas:
//   icon-512.png          icono de la ficha (512 × 512)
//   feature-graphic.png   gráfico destacado (1024 × 500)
// Uso, desde la raíz (necesita las capturas de screenshots/, ver README.md):
//   node android/store/make-graphics.mjs
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../frontend/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const dataUrl = async (path) => `data:image/png;base64,${(await readFile(here(path))).toString('base64')}`;

const logo = await dataUrl('../../frontend/public/pwa-logo.png');
const left = await dataUrl('./screenshots/01-inicio.png');
const right = await dataUrl('./screenshots/02-entreno-en-curso.png');

const browser = await chromium.launch();
try {
  const icon = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await icon.setContent(`<style>body{margin:0}img{display:block;width:512px;height:512px}</style><img src="${logo}">`);
  await icon.locator('img').evaluate((img) => img.decode());
  await icon.screenshot({ path: here('./icon-512.png') });

  const feature = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await feature.setContent(`<!doctype html>
<link href="https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@500;700&display=swap" rel="stylesheet">
<style>
  body { margin: 0; width: 1024px; height: 500px; overflow: hidden; position: relative;
         background: #f3ecdc; font-family: Inter, sans-serif; }
  .ink { position: absolute; inset: 0; background: #0f172a;
         clip-path: polygon(80% 0, 100% 0, 100% 100%, 52% 100%); }
  .text { position: absolute; left: 60px; top: 72px; width: 450px; color: #0f172a; }
  .mark { width: 76px; height: 76px; border-radius: 16px; display: block; margin-bottom: 24px; }
  h1 { font-family: Anton, sans-serif; font-weight: 400; font-size: 64px; line-height: 1; margin: 0;
       letter-spacing: .5px; text-transform: uppercase; }
  p { font-size: 22px; font-weight: 500; line-height: 1.35; margin: 18px 0 0; }
  .phone { position: absolute; width: 176px; height: 313px; border-radius: 22px; overflow: hidden;
           border: 6px solid #05070d; box-shadow: 0 20px 44px rgba(0,0,0,.4); background: #000; }
  .phone img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
  .a { left: 590px; top: 92px; transform: rotate(-4deg); }
  .b { left: 790px; top: 80px; transform: rotate(4deg); }
</style>
<div class="ink"></div>
<div class="text">
  <img class="mark" src="${logo}">
  <h1>Entrena, come<br>y progresa</h1>
  <p>Series, comidas y peso en tu móvil. Y tu entrenador, en la misma app.</p>
</div>
<div class="phone a"><img src="${left}"></div>
<div class="phone b"><img src="${right}"></div>`);
  await feature.evaluate(async () => {
    await Promise.all(['400 16px Anton', '500 16px Inter'].map((font) => document.fonts.load(font)));
    await Promise.all([...document.images].map((img) => img.decode()));
  });
  await feature.screenshot({ path: here('./feature-graphic.png') });
  console.log('✓ icon-512.png, feature-graphic.png');
} finally {
  await browser.close();
}
