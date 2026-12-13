// Minimal PNG encoder/decoder for Node (zlib only), used by the pack and contact-sheet scripts.
import {deflateSync, inflateSync} from 'node:zlib';

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = b => { let c = -1; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length), t = Buffer.from(type, 'latin1');
  out.writeUInt32BE(data.length, 0); t.copy(out, 4); Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([t, Buffer.from(data)])), 8 + data.length);
  return out;
}
const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function ihdr(w, h, depth, type) { const b = Buffer.alloc(13); b.writeUInt32BE(w, 0); b.writeUInt32BE(h, 4); b[8] = depth; b[9] = type; return chunk('IHDR', b); }
// Rows with PNG filter 'Up' (2): good for flat silhouettes and photos alike, and deterministic.
function rows(w, h, bpp, px) {
  const stride = w * bpp, raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = y ? 2 : 0;
    for (let i = 0; i < stride; i++) { const v = px[y * stride + i]; raw[y * (stride + 1) + 1 + i] = y ? (v - px[(y - 1) * stride + i]) & 255 : v; }
  }
  return deflateSync(raw, {level: 9});
}

/** RGBA (Uint8Array, w*h*4) -> PNG bytes */
export function encodeRGBA(w, h, rgba) {
  return Buffer.concat([SIG, ihdr(w, h, 8, 6), chunk('IDAT', rows(w, h, 4, rgba)), chunk('IEND', [])]);
}

/** Single-colour silhouette: alpha (Uint8Array, w*h) and an [r,g,b] colour -> 8-bit palette PNG with tRNS.
    Decodes to exactly the same RGBA as the browser's canvas PNG of that silhouette, at a fraction of the size. */
export function encodeAlphaPNG(w, h, alpha, [r, g, b]) {
  const used = new Uint8Array(256); for (const a of alpha) used[a] = 1;
  const lv = [...used.keys()].filter(i => used[i]), map = new Uint8Array(256); lv.forEach((a, i) => map[a] = i);
  const plte = Buffer.alloc(lv.length * 3), trns = Buffer.alloc(lv.length);
  lv.forEach((a, i) => { plte[i * 3] = a ? r : 0; plte[i * 3 + 1] = a ? g : 0; plte[i * 3 + 2] = a ? b : 0; trns[i] = a; });
  const idx = new Uint8Array(w * h); for (let i = 0; i < idx.length; i++) idx[i] = map[alpha[i]];
  return Buffer.concat([SIG, ihdr(w, h, 8, 3), chunk('PLTE', plte), chunk('tRNS', trns), chunk('IDAT', rows(w, h, 1, idx)), chunk('IEND', [])]);
}

/** PNG bytes -> {W,H,data: RGBA}. Handles 8-bit RGB, RGBA, gray, gray+alpha and palette (with tRNS), non-interlaced. */
export function decodePNG(buf) {
  buf = Buffer.from(buf);
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('Not a PNG');
  let p = 8, W, H, depth, type, inter, plte, trns; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), t = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len); p += 12 + len;
    if (t === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); depth = d[8]; type = d[9]; inter = d[12]; }
    else if (t === 'PLTE') plte = d; else if (t === 'tRNS') trns = d; else if (t === 'IDAT') idat.push(d); else if (t === 'IEND') break;
  }
  if (depth !== 8 || inter) throw new Error(`Unsupported PNG (depth ${depth}, interlace ${inter})`);
  const bpp = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[type], stride = W * bpp, raw = inflateSync(Buffer.concat(idat)), px = new Uint8Array(stride * H);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), o = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? px[o + i - bpp] : 0, b = y ? px[o - stride + i] : 0, c = i >= bpp && y ? px[o - stride + i - bpp] : 0;
      let v = src[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[o + i] = v;
    }
  }
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const q = i * 4;
    if (type === 6) { out.set(px.subarray(i * 4, i * 4 + 4), q); continue; }
    if (type === 2) { out[q] = px[i * 3]; out[q + 1] = px[i * 3 + 1]; out[q + 2] = px[i * 3 + 2]; out[q + 3] = 255; continue; }
    if (type === 0 || type === 4) { out[q] = out[q + 1] = out[q + 2] = px[i * bpp]; out[q + 3] = type === 4 ? px[i * 2 + 1] : 255; continue; }
    const k = px[i]; out[q] = plte[k * 3]; out[q + 1] = plte[k * 3 + 1]; out[q + 2] = plte[k * 3 + 2]; out[q + 3] = trns && k < trns.length ? trns[k] : 255;
  }
  return {W, H, data: out};
}
