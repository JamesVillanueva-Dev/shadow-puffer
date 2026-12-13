#!/usr/bin/env node
// Contact sheets for checking a pack by eye: one PNG per character with every shadow, the reveal image, and (with --old)
// the same move from an older pack beside it. Dropped moves are listed with the reason from the build report.
//
//   node scripts/contact-sheet.mjs [--pack packs/smash.shadowpack.json] [--old some/older.shadowpack.json] [--out .cache/contact]
//
// Renders with headless Chrome (set CHROME to its path if it isn't found). The sheets show game footage: they go in
// .cache/, which is gitignored. Never commit them.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './ufd.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d };
const PACK = resolve(ROOT, arg('--pack', 'packs/smash.shadowpack.json')), OLD = arg('--old'), OUT = resolve(ROOT, arg('--out', '.cache/contact'));
const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync) || 'google-chrome';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const moves = JSON.parse(readFileSync(PACK, 'utf8')).moves;
const old = OLD ? new Map(JSON.parse(readFileSync(resolve(ROOT, OLD), 'utf8')).moves.map(m => [m.id, m])) : null;
const repPath = PACK.replace(/\.shadowpack\.json$/, '.report.json'), rep = existsSync(repPath) ? JSON.parse(readFileSync(repPath, 'utf8')) : { moves: [], dropped: [] };
const info = new Map(rep.moves.map(m => [m.id, m]));
const chars = [...new Set([...moves.map(m => m.char), ...rep.dropped.map(d => d.char)])];
mkdirSync(OUT, { recursive: true });

const COLS = 4, CELL = 150;
const page = (title, body) => `<!DOCTYPE html><meta charset="utf-8"><title>${esc(title)}</title><style>
body{margin:0;padding:16px;background:#0b1a1d;color:#dfe9e7;font:13px/1.3 system-ui,sans-serif}h1{font-size:20px;margin:0 0 10px}
.g{display:grid;grid-template-columns:repeat(${COLS},auto);gap:10px;justify-content:start}.c{background:#12282c;border-radius:8px;padding:6px}
.r{display:flex;gap:4px}.r img,.r span{width:${CELL}px;height:${CELL}px;object-fit:contain;border-radius:4px;display:block}
.sil{background:radial-gradient(circle,#fff 0,#e4f1ed 55%,#b9d7d0 100%)}.old{background:#d8d2c4}.rev{background:#404040}
.r span{display:grid;place-items:center;background:#22383c;color:#8aa;font-size:12px;text-align:center}
b{color:#ffc53d}i{color:#8aa;font-style:normal}.d{color:#ff8a6a;margin-top:10px}</style>
<h1>${esc(title)}</h1>${body}`;

for (const ch of chars) {
  const list = moves.filter(m => m.char === ch), dropped = rep.dropped.filter(d => d.char === ch);
  const cells = list.map(m => {
    const r = info.get(m.id), o = old && old.get(m.id);
    return `<div class="c"><div class="r"><img class="sil" src="${m.sil}">${old ? (o ? `<img class="sil old" src="${o.sil}">` : '<span>not in old pack</span>') : ''}<img class="rev" src="${m.rev}"></div>
<b>${esc(m.move)}</b> <i>${r ? `frame ${r.frame + 1}/${r.frames}${r.fallback ? `, choice ${r.fallback + 1}` : ''}, ${r.size.join('×')}` : ''}</i></div>`;
  });
  for (const d of dropped) {
    const o = old && old.get(d.id);
    cells.push(`<div class="c"><div class="r"><span>dropped</span>${old ? (o ? `<img class="sil old" src="${o.sil}">` : '<span>not in old pack</span>') : ''}</div>
<b>${esc(d.move)}</b><div class="d">${esc(d.reason)}</div></div>`);
  }
  const rows = Math.ceil(cells.length / COLS), w = 40 + COLS * ((old ? 3 : 2) * (CELL + 4) + 22), h = 70 + rows * (CELL + 58);
  const html = join(OUT, ch.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.html'), png = html.replace(/\.html$/, '.png');
  writeFileSync(html, page(`${ch}: ${list.length} shadows${old ? ' (new, old, reveal)' : ''}${dropped.length ? `, ${dropped.length} dropped` : ''}`, `<div class="g">${cells.join('')}</div>`));
  const r = spawnSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--screenshot=${png}`, `--window-size=${w},${h}`, pathToFileURL(html).href], { stdio: 'ignore' });
  console.log(r.status === 0 && existsSync(png) ? png : `${html} (couldn't run Chrome to make the PNG: open the HTML instead)`);
}
