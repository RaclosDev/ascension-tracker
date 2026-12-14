import console from 'node:console';
import process from 'node:process';
import { readFile, readdir, stat } from 'node:fs/promises';
import { resolve, relative, isAbsolute } from 'node:path';
import { gzipSync } from 'node:zlib';
import ts from 'typescript';

const dist = resolve(import.meta.dirname, '../dist');
const assets = await readdir(resolve(dist, 'assets'));
let failed = false;
function check(label, bytes, limit) {
  console.log(`${label}: ${bytes} / ${limit} bytes`);
  if (bytes > limit) failed = true;
}
for (const [extension, limit] of [['js', 180_000], ['css', 40_000]]) {
  const matches = assets.filter(name => new RegExp(`^index-.*\\.${extension}$`).test(name));
  if (matches.length !== 1) throw new Error(`Expected one main ${extension} asset, found ${matches.length}`);
  check(`Main ${extension} (gzip)`, gzipSync(await readFile(resolve(dist, 'assets', matches[0]))).length, limit);
}

// Read the emitted manifest, so exclusions cannot drift from the PWA build configuration.
const source = ts.createSourceFile('sw.js', await readFile(resolve(dist, 'sw.js'), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const manifests = [];
function visit(node) {
  if (ts.isArrayLiteralExpression(node) && node.elements.length > 0) {
    const urls = node.elements.map(entry => {
      if (!ts.isObjectLiteralExpression(entry)) return null;
      const properties = entry.properties.filter(ts.isPropertyAssignment);
      const url = properties.find(property => property.name.getText(source).replaceAll('"', '') === 'url');
      const revision = properties.find(property => property.name.getText(source).replaceAll('"', '') === 'revision');
      return url && revision && ts.isStringLiteral(url.initializer) ? url.initializer.text : null;
    });
    if (urls.every(url => url !== null)) manifests.push(urls);
  }
  ts.forEachChild(node, visit);
}
visit(source);
if (manifests.length !== 1) throw new Error(`Expected one precache manifest, found ${manifests.length}`);
const precached = new Set(manifests[0]);
let total = 0;
for (const url of precached) {
  const file = resolve(dist, url);
  const path = relative(dist, file);
  if (path.startsWith('..') || isAbsolute(path)) throw new Error(`Precache path outside dist: ${url}`);
  total += (await stat(file)).size;
}
// What the installed app downloads once, in the background, to open offline: the shell and the
// athlete's screens (about 2.7 MB raw, 0.75 MB in brotli, in December 2026). Coach screens, the
// barcode scanner and a new account's first steps stay out (vite.config.ts, globIgnores).
check('Precache (uncompressed)', total, 3_000_000);

// Offline the app opens from the precache alone: the shell, what it links and, for every precached
// chunk, the chunks it imports. A chunk left out of it breaks every screen that imports it.
function fail(message) {
  console.error(`Precache: ${message}`);
  failed = true;
}
const shell = await readFile(resolve(dist, 'app.html'), 'utf8').catch(() => '');
if (!shell) fail('the build has no app shell (dist/app.html)');
if (!precached.has('app.html')) fail('missing the app shell (app.html)');
const linked = [...shell.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map(match => match[1]);
if (!linked.some(url => url.endsWith('.js'))) fail('app.html links no JS');
for (const url of linked) if (!precached.has(url)) fail(`missing ${url}, linked by app.html`);
let chunks = 0;
for (const url of precached) {
  if (!/^assets\/.+\.js$/.test(url)) continue;
  chunks++;
  const code = await readFile(resolve(dist, url), 'utf8');
  for (const [, name] of code.matchAll(/(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g)) {
    if (!precached.has(`assets/${name}`)) fail(`${url} imports assets/${name}, which is not precached`);
  }
}
console.log(`Precache: app.html, ${linked.length} linked assets and ${chunks} chunks checked`);
if (failed) process.exitCode = 1;
