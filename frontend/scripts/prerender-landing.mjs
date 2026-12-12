// After `vite build`: gives each landing (/ and /entrenadores) its own HTML (landing.html and
// entrenadores.html, served by nginx and Vercel for those two addresses), with its title,
// description, Open Graph tags, canonical and the headline already inside #root. Link previews,
// search engines and crawlers that do not run JavaScript see the page; React replaces it on mount
// (createRoot, no hydration). Signed-in visitors never see it: prerender-guard.js hides it first.
import console from 'node:console';
import { URL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ORIGIN = 'https://ascension.raclos.es';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const copy = JSON.parse(
  readFileSync(new URL('../src/components/landing/portada/copy.json', import.meta.url), 'utf8'),
);
const template = readFileSync(`${dist}index.html`, 'utf8');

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
  html = setMeta(html, 'name', 'description', c.meta);
  html = setMeta(html, 'property', 'og:description', c.meta);
  html = setMeta(html, 'property', 'og:url', url);
  html = setMeta(html, 'property', 'og:title', title);
  html = html.replace(
    '</head>',
    `  <link rel="canonical" href="${url}">\n` +
      '  <style>.has-session [data-prerender]{display:none}</style>\n' +
      '  <script src="/prerender-guard.js"></script>\n</head>',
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

// index.html stays empty: it is also the fallback of every other route (the demo, the access…).
writeFileSync(`${dist}landing.html`, page(copy.athlete));
writeFileSync(`${dist}entrenadores.html`, page(copy.coach));
console.log('prerender: / y /entrenadores');
