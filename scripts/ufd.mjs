// Polite, cached access to ultimateframedata.com for the Node scripts.
// Every download is stored under .cache/ufd/ (gitignored: it holds game footage),
// so reruns never fetch the same file twice. Requests run one at a time with a pause.
import {mkdir, readFile, writeFile, access} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CACHE = join(ROOT, '.cache', 'ufd');
export const BASE = 'https://ultimateframedata.com/';
const UA = 'shadow-puffer-pack-builder (hobby party game; cached, one request at a time)';
const DELAY = 1200;
let last = 0;

const exists = p => access(p).then(() => true, () => false);

/** Local path for a UFD URL: /mario -> pages/mario.html, /hitboxes/mario/X.gif -> hitboxes/mario/X.gif */
export function cachePath(url, dir = CACHE) {
  const u = new URL(url, BASE);
  let p = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  if (!/\.[a-z0-9]+$/i.test(p)) p = join('pages', (p || 'index') + '.html');
  return join(dir, p);
}

/** Fetch a UFD URL as bytes, from cache when possible. Extra dirs are checked first (e.g. fixtures/). */
export async function cachedGet(url, {dirs = [], log = true} = {}) {
  for (const d of [...dirs, CACHE]) {
    const p = cachePath(url, d);
    if (await exists(p)) return new Uint8Array(await readFile(p));
  }
  const wait = last + DELAY - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  if (log) console.log('  fetch', url);
  let res;
  try { res = await fetch(new URL(url, BASE), {headers: {'User-Agent': UA}}); }
  finally { last = Date.now(); }
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const p = cachePath(url);
  await mkdir(dirname(p), {recursive: true});
  await writeFile(p, buf);
  return buf;
}

/** Copy a cached download into another folder (used to build fixtures/). */
export async function saveTo(url, buf, dir) {
  const p = cachePath(url, dir);
  await mkdir(dirname(p), {recursive: true});
  await writeFile(p, buf);
  return p;
}

const text = s => s.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/**
 * Read a UFD character page's HTML into the same shape the browser builder reads from the DOM:
 * {name, entries:[{cat, name, srcs:[absolute URLs]}]} in page order.
 */
export function parseCharacterPage(html, pageUrl) {
  const name = text((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '').split(' - ')[0].trim();
  const entries = [];
  let cat = '';
  const re = /<h2[^>]*class="movecategory"[^>]*>([\s\S]*?)<\/h2>|<div class="movecontainer[^"]*">([\s\S]*?)(?=<div class="movecontainer|<h2[^>]*class="movecategory"|<\/body>|$)/gi;
  for (const m of html.matchAll(re)) {
    if (m[1] != null) { cat = text(m[1]); continue; }
    const body = m[2];
    const nm = body.match(/<div class="movename">([\s\S]*?)<\/div>/i);
    if (!nm) continue;
    const srcs = [...body.matchAll(/<img[^>]*data-src="([^"]+)"/gi)].map(s => new URL(s[1].replace(/&amp;/g, '&'), pageUrl).href);
    entries.push({cat, name: text(nm[1]), srcs});
  }
  return {name, entries};
}
