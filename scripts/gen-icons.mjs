// Generates PWA PNG icons (192, 512, maskable 512, apple-touch 180)
// with zero dependencies — encodes PNG manually via zlib.
// Icon: white wallet on teal — a universally recognized "money" symbol.
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'public',
  'icons'
);
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  if (!crc32.table) {
    crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++)
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crc32.table[n] = c;
    }
  }
  let c = ~0;
  for (const b of buf) c = (c >>> 8) ^ crc32.table[(c ^ b) & 0xff];
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}

function encodePNG(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const BG = [13, 148, 136]; // teal #0d9488
const FG = [255, 255, 255]; // white
const CARD = [153, 246, 228]; // mint #99f6e4
const DARK = [15, 118, 110]; // dark teal #0f766e

function paint(px, i, [r, g, b], a = 255) {
  px[i] = r;
  px[i + 1] = g;
  px[i + 2] = b;
  px[i + 3] = a;
}

// point inside rounded-rect test
function inRound(x, y, x1, y1, x2, y2, rad) {
  if (x < x1 || x > x2 || y < y1 || y > y2) return false;
  const cx = Math.min(Math.max(x, x1 + rad), x2 - rad);
  const cy = Math.min(Math.max(y, y1 + rad), y2 - rad);
  return (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad;
}

function makeIcon(size, { maskable = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const safe = maskable ? size * 0.8 : size;
  const cx = size / 2;

  // wallet geometry
  const w = safe * 0.62;
  const h = safe * 0.4;
  const x1 = cx - w / 2;
  const x2 = cx + w / 2;
  const y1 = size / 2 - h * 0.4;
  const y2 = y1 + h;
  // card peeking out the top
  const card = {
    x1: x1 + w * 0.14,
    x2: x1 + w * 0.68,
    y1: y1 - safe * 0.1,
    y2: y1 + safe * 0.04,
  };
  // clasp pocket on the right
  const pocket = {
    x1: x2 - w * 0.3,
    x2,
    y1: y1 + h * 0.26,
    y2: y1 + h * 0.74,
  };
  const clasp = {
    cx: pocket.x1 + (pocket.x2 - pocket.x1) * 0.42,
    cy: (pocket.y1 + pocket.y2) / 2,
    r: h * 0.11,
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (
        !maskable &&
        !inRound(x, y, 0, 0, size - 1, size - 1, size * 0.22)
      ) {
        paint(px, i, [0, 0, 0], 0);
        continue;
      }
      let col = BG;
      if (
        inRound(x, y, card.x1, card.y1, card.x2, card.y2, safe * 0.03)
      )
        col = CARD;
      if (inRound(x, y, x1, y1, x2, y2, h * 0.18)) col = FG;
      if (
        inRound(
          x,
          y,
          pocket.x1,
          pocket.y1,
          pocket.x2,
          pocket.y2,
          h * 0.12
        )
      )
        col = DARK;
      if ((x - clasp.cx) ** 2 + (y - clasp.cy) ** 2 <= clasp.r ** 2)
        col = FG;
      paint(px, i, col);
    }
  }
  return encodePNG(size, size, px);
}

const targets = [
  ['icon-192.png', makeIcon(192)],
  ['icon-512.png', makeIcon(512)],
  ['icon-maskable-512.png', makeIcon(512, { maskable: true })],
  ['apple-touch-icon.png', makeIcon(180, { maskable: true })],
];

for (const [name, buf] of targets) {
  fs.writeFileSync(path.join(outDir, name), buf);
  console.log('wrote', name, buf.length, 'bytes');
}
