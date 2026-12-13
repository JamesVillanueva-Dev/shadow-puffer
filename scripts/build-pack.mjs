// Builds packs/smash.shadowpack.json from Ultimate Frame Data.
//
//   node scripts/build-pack.mjs                       default 12 characters
//   node scripts/build-pack.mjs mario kirby           just these (UFD page slugs)
//   node scripts/build-pack.mjs --out packs/x.shadowpack.json --quality 80 mario
//
// Per character it takes up to 16 moves (tilts, dash attack, smashes, aerials, specials; the first GIF in each slot),
// using the same move picking and image code as the game's console builder (src/moves.js, src/shadow.js), so both make
// the same shadows. Pages and GIFs are fetched one at a time and cached in .cache/ufd/ (gitignored).
// Needs cwebp for the reveal images (brew install webp). Packs hold game footage: never commit them.
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {deflateSync} from 'node:zlib';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {ROOT, BASE, cachedGet, parseCharacterPage} from './ufd.mjs';
import {encodeRGBA} from './png.mjs';

const require = createRequire(import.meta.url);
const {norm, parseMoveName, pickUfdMoves} = require('../src/moves.js');
const S = require('../src/shadow.js');

export const DEFAULT_CHARS = ['mario', 'link', 'kirby', 'pikachu', 'fox', 'samus', 'donkey_kong', 'captain_falcon', 'sonic', 'cloud', 'joker', 'steve'];
// Same quality the browser builder asks canvas for (toDataURL('image/webp', 0.8)).
const QUALITY = 80;
const FIXTURES = join(ROOT, 'fixtures');

export function silPNG(alpha, w, h) {
  const {lv, raw} = S.pngRows(w, h, alpha);
  return Buffer.from(S.pngWrap(w, h, lv, deflateSync(raw, {level: 9}), S.SIL_RGB()));
}

let tmp = null;
export function revWebP(rgba, w, h, quality = QUALITY) {
  tmp = tmp || mkdtempSync(join(tmpdir(), 'shadow-puffer-'));
  const src = join(tmp, 'rev.png'), out = join(tmp, 'rev.webp');
  writeFileSync(src, encodeRGBA(w, h, rgba));
  const r = spawnSync('cwebp', ['-quiet', '-q', String(quality), '-m', '6', '-sharp_yuv', src, '-o', out]);
  if (r.error) throw new Error('cwebp not found. Install it with "brew install webp" (or your package manager\'s webp package).');
  if (r.status) throw new Error('cwebp failed: ' + r.stderr);
  return readFileSync(out);
}
const dataURL = (type, buf) => `data:${type};base64,${Buffer.from(buf).toString('base64')}`;

/** Shadow for one GIF's bytes: {sil, rev, fi, n, tried} or {drop: reason}. */
export function shadowFromGif(bytes, quality = QUALITY) {
  const r = S.makeShadowData(fn => S.decodeGif(bytes, fn));
  if (r.drop) return {drop: r.drop, fi: r.fi, n: r.n};
  const {ow, oh} = r.box;
  return {sil: dataURL('image/png', silPNG(r.alpha, ow, oh)), rev: dataURL('image/webp', revWebP(r.rgba, ow, oh, quality)), fi: r.fi, n: r.n, tried: r.tried, size: [ow, oh]};
}

async function main() {
  const args = process.argv.slice(2), opt = {out: join(ROOT, 'packs', 'smash.shadowpack.json'), quality: QUALITY}, chars = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') opt.out = args[++i];
    else if (args[i] === '--quality') opt.quality = +args[++i];
    else chars.push(args[i]);
  }
  const list = chars.length ? chars : DEFAULT_CHARS, moves = [], report = {built: new Date().toISOString(), moves: [], dropped: []};
  for (const slug of list) {
    const url = BASE + slug, page = parseCharacterPage(new TextDecoder().decode(await cachedGet(url, {dirs: [FIXTURES]})), url);
    if (!page.entries.length) { console.warn(`${slug}: no moves found on ${url}`); continue; }
    const picks = pickUfdMoves(page.entries, 16);
    console.log(`${page.name}: ${picks.length} moves`);
    for (const it of picks) {
      const id = 'u-' + norm(page.name) + '-' + norm(it.t), t0 = Date.now();
      let s;
      try { s = shadowFromGif(await cachedGet(it.u, {dirs: [FIXTURES]}), opt.quality); }
      catch (e) { s = {drop: 'error: ' + e.message}; }
      const gif = it.u.slice(BASE.length);
      if (s.drop) {
        console.log(`  DROP ${it.t}: ${s.drop}`);
        report.dropped.push({id, char: page.name, move: it.t, gif, reason: s.drop});
        continue;
      }
      moves.push({id, char: page.name, ...parseMoveName(it.t), sil: s.sil, rev: s.rev});
      report.moves.push({id, char: page.name, move: it.t, gif, frame: s.fi, frames: s.n, fallback: s.tried || 0, size: s.size});
      console.log(`  ${it.t.padEnd(40)} frame ${s.fi + 1}/${s.n}${s.tried ? ` (candidate ${s.tried + 1})` : ''}  ${((s.sil.length + s.rev.length) / 1024).toFixed(0)} KB  ${Date.now() - t0} ms`);
    }
  }
  mkdirSync(dirname(opt.out), {recursive: true});
  const json = JSON.stringify({app: 'shadow-puffer', v: 1, moves});
  writeFileSync(opt.out, json);
  writeFileSync(opt.out.replace(/\.shadowpack\.json$|\.json$/, '') + '.report.json', JSON.stringify(report, null, 1));
  console.log(`\nWrote ${moves.length} shadows (${(json.length / 1048576).toFixed(2)} MB) to ${opt.out}`);
  if (report.dropped.length) { console.log(`Dropped ${report.dropped.length}:`); for (const d of report.dropped) console.log(`  ${d.char}, ${d.move}: ${d.reason}`); }
  if (tmp) rmSync(tmp, {recursive: true, force: true});
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e); process.exit(1); });
