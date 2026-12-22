// After `vite build`: gives each landing (/ and /entrenadores) its own HTML, with its title,
// description, Open Graph tags, canonical and the headline already inside #root. Link previews,
// search engines and crawlers that do not run JavaScript see the page; React replaces it on mount
// (createRoot, no hydration). Signed-in visitors never see it: prerender-guard.js hides it first.
//
//   index.html         the athletes' landing. Hosts serve it for "/" before any rewrite.
//   entrenadores.html  the coaches' landing (/entrenadores).
//   app.html           the app shell (the start-up logo, no landing): every other address, and
//                      the service worker's offline fallback.
//   privacidad.html…   the shell with the title of each legal page.
//   404.html           the shell again, for hosts that answer unknown addresses with it.
import console from 'node:console';
import process from 'node:process';
import { URL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ORIGIN = 'https://ascension.raclos.es';
// The output folder comes from vite.config.ts (prerenderLandings); dist by default.
const dist = process.argv[2]
  ? `${process.argv[2].replace(/[\\/]$/, '')}/`
  : fileURLToPath(new URL('../dist/', import.meta.url));
const copy = JSON.parse(
  readFileSync(new URL('../src/components/landing/portada/copy.json', import.meta.url), 'utf8'),
);
const template = readFileSync(`${dist}index.html`, 'utf8');
if (!template.includes('<div id="root"></div>')) {
  throw new Error('dist/index.html is not the empty app shell: run `vite build` first');
}

// The landing is a lazy chunk: its CSS goes in the head (the prerendered headline is styled before
// any JS runs) and its JS is fetched alongside the entry instead of after it.
const manifestPath = `${dist}.vite/manifest.json`;
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const landing = manifest['src/pages/LandingPage.tsx'];
if (!landing?.isDynamicEntry) throw new Error('LandingPage.tsx must stay a lazy chunk');
const landingCss = [];
const landingJs = [landing.file];
const seen = new Set();
(function collect(entry) {
  for (const css of entry.css ?? []) {
    if (!landingCss.includes(css) && !template.includes(css)) landingCss.push(css);
  }
  for (const key of entry.imports ?? []) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (!template.includes(manifest[key].file)) landingJs.push(manifest[key].file);
    collect(manifest[key]);
  }
})(landing);
const landingHead =
  // crossorigin like Vite's own links: otherwise the browser downloads them a second time.
  landingCss.map((css) => `  <link rel="stylesheet" crossorigin href="/${css}">\n`).join('') +
  landingJs.map((js) => `  <link rel="modulepreload" crossorigin href="/${js}">\n`).join('');

const esc = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function setMeta(html, attr, name, content) {
  const re = new RegExp(`(<meta ${attr}="${name}" content=")[^"]*(")`);
  if (!re.test(html)) throw new Error(`index.html has no <meta ${attr}="${name}">`);
  return html.replace(re, `$1${esc(content)}$2`);
}

function page(c) {
  const url = `${ORIGIN}${c.path}`;
  const title = `${c.pageTitle} · Ascension`;
  let html = template.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  // The guard blocks the first paint until it runs: right after theme-boot.js, so the browser asks
  // for it first instead of behind the app's chunks (first paint 1.4 s → 1.05 s on a slow phone).
  const boot = '<script src="/theme-boot.js"></script>';
  if (!html.includes(boot)) throw new Error('index.html has no theme-boot.js script');
  html = html.replace(boot, `${boot}\n  <script src="/prerender-guard.js"></script>`);
  html = setMeta(html, 'name', 'description', c.meta);
  html = setMeta(html, 'property', 'og:description', c.meta);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'property', 'og:title', title);
  html = html.replace(
    '</head>',
    `  <link rel="canonical" href="${url}">\n` +
      '  <style>.has-session [data-prerender]{display:none}</style>\n' +
      landingHead +
      '</head>',
  );
  const links = c.note.map((n) => `<li>${esc(n)}</li>`).join('');
  const body =
    `<div class="landing portada" data-prerender><main><section class="p-wall"><div class="p-hero">` +
    `<h1 class="p-display">${esc(c.title[0])} <em>${esc(c.title[1])}</em></h1>` +
    `<p class="p-lede">${esc(c.lede)}</p>` +
    `<div class="p-cta"><a class="p-btn p-btn--ink p-btn--lg" href="/registro">${esc(c.primary)}</a>` +
    `<a class="p-btn p-btn--lg" href="${c.secondary.href}">${esc(c.secondary.label)}</a></div>` +
    (links ? `<ul class="p-trust">${links}</ul>` : '') +
    `</div></section></main>` +
    `<footer class="p-pie"><div class="p-wrap p-pie__row"><nav aria-label="Enlaces del pie">` +
    `<a href="/">Para atletas</a><a href="/entrenadores">Para entrenadores</a>` +
    `<a href="/demo">Demo</a><a href="/login">Entrar</a>` +
    `<a href="/privacidad">Privacidad</a><a href="/terminos">Términos</a>` +
    `</nav></div></footer></div>`;
  if (!html.includes('<div id="root"></div>')) throw new Error('index.html has no empty #root');
  return html.replace('<div id="root"></div>', `<div id="root">${body}</div>`);
}

// The shell shows the start-up logo from its first paint, before any JS: the same markup as
// PageLoader.tsx, so React takes over without a flicker. The logo's font, the body font and the look's
// own sheets (utils/appStyles.ts) are asked for at once instead of after the JS.
function shell() {
  const asset = (source, pick) => {
    const file = pick(manifest[source] ?? {});
    if (!file) throw new Error(`the build manifest has no ${source}`);
    return file;
  };
  const fonts = ['anton-latin-400', 'inter-latin-400-700'].map((name) =>
    asset(`src/assets/fonts/${name}.woff2`, (entry) => entry.file),
  );
  const sheets = ['mac', 'mac-athlete'].map((name) =>
    asset(`src/${name}.css`, (entry) => entry.file),
  );
  const head =
    fonts
      .map((f) => `  <link rel="preload" as="font" type="font/woff2" crossorigin href="/${f}">\n`)
      .join('') +
    sheets.map((f) => `  <link rel="preload" as="style" crossorigin href="/${f}">\n`).join('');
  const logo =
    '<div class="page-loader"><span class="app-wordmark">Ascension' +
    '<span class="app-wordmark-dot">.</span></span></div>';
  return template
    .replace('</head>', `${head}</head>`)
    .replace('<div id="root"></div>', `<div id="root">${logo}</div>`);
}

// The shell keeps its own file: it is the fallback of every other route (the demo, the access…) and
// what the service worker opens offline.
// The legal pages open the app like any other address, but with their own title and description.
const LEGAL = {
  privacidad: [
    'Política de privacidad',
    'Qué datos trata Ascension, para qué, con quién los comparte y cómo descargarlos o borrarlos.',
  ],
  terminos: ['Términos de uso', 'Las condiciones para usar Ascension como atleta.'],
  'terminos-entrenadores': [
    'Condiciones para entrenadores',
    'Planes, pagos y tratamiento de los datos de tus atletas en Ascension.',
  ],
};
function legalShell([name, description], path) {
  const title = `${name} · Ascension`;
  const url = `${ORIGIN}/${path}`;
  let html = shell().replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = setMeta(html, 'name', 'description', description);
  html = setMeta(html, 'property', 'og:description', description);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'property', 'og:title', title);
  return html.replace('</head>', `  <link rel="canonical" href="${url}">\n</head>`);
}

writeFileSync(`${dist}app.html`, shell());
// What an unknown address gets, with a 404 status: the same app, which says the page does not exist.
writeFileSync(`${dist}404.html`, shell());
for (const [path, texts] of Object.entries(LEGAL))
  writeFileSync(`${dist}${path}.html`, legalShell(texts, path));
writeFileSync(`${dist}index.html`, page(copy.athlete));
writeFileSync(`${dist}entrenadores.html`, page(copy.coach));
console.log('prerender: / (index.html), /entrenadores y app.html');
