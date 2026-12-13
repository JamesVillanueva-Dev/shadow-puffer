// Downloads the GIFs used to tune overlay removal into fixtures/ (gitignored).
// Requests go one at a time through the shared cache, so a rerun downloads nothing.
//   node scripts/fetch-fixtures.mjs
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {ROOT, BASE, cachedGet, saveTo, parseCharacterPage} from './ufd.mjs';

const {pickUfdMoves} = createRequire(import.meta.url)('../src/moves.js');
export const FIXTURES = join(ROOT, 'fixtures');

// [character slug, move slot] pairs. The first block is the required set; the rest add awkward cases.
export const SET = [
  ['mario', 'fsmash'], ['mario', 'nair'], ['kirby', 'nair'], ['pikachu', 'fsmash'], ['fox', 'fair'],
  ['cloud', 'uair'], ['steve', 'downb'], ['joker', 'downb'], ['peach', 'dsmash'], ['donkey_kong', 'dashattack'],
  ['link', 'upb'], ['samus', 'upb'], ['captain_falcon', 'neutralb'], ['sonic', 'fsmash'], ['kirby', 'dair'],
  ['steve', 'fsmash'], ['joker', 'nair'], ['pikachu', 'downb'],
];

export async function fixtureList() {
  const out = [];
  for (const [slug, slot] of SET) {
    const url = BASE + slug;
    const page = parseCharacterPage(new TextDecoder().decode(await cachedGet(url, {dirs: [FIXTURES]})), url);
    const mv = pickUfdMoves(page.entries, 99).find(m => m.slot === slot);
    if (!mv) { console.warn(`no GIF for ${slug} ${slot}`); continue; }
    out.push({slug, slot, char: page.name, t: mv.t, u: mv.u});
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const f of await fixtureList()) {
    const buf = await cachedGet(f.u, {dirs: [FIXTURES]});
    const p = await saveTo(f.u, buf, FIXTURES);
    console.log(`${f.char.padEnd(15)} ${f.t.padEnd(32)} ${p.slice(ROOT.length + 1)} (${(buf.length / 1024).toFixed(0)} KB)`);
  }
}
