// Generates Capacitor source assets (assets/) — zero deps, same PNG
// encoder + wallet artwork as gen-icons.mjs.
//   icon-only.png        1024  store/listing icon (rounded)
//   icon-foreground.png  1024  adaptive-icon artwork on transparency
//   icon-background.png  1024  adaptive-icon solid teal layer
//   splash.png           2732  teal splash, centered wallet
//   splash-dark.png      2732  dark splash (matches dark theme bg)
// Then run:  npx capacitor-assets generate --android
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'assets'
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
  ihdr[8] = 8;
  ihdr[9] = 6;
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
const FG = [255, 255, 255];
const CARD = [153, 246, 228];
const DARK = [15, 118, 110];
const NIGHT = [11, 18, 32]; // dark theme --bg #0b1220

function paint(px, i, [r, g, b], a = 255) {
  px[i] = r;
  px[i + 1] = g;
  px[i + 2] = b;
  px[i + 3] = a;
}

function inRound(x, y, x1, y1, x2, y2, rad) {
  if (x < x1 || x > x2 || y < y1 || y > y2) return false;
  const cx = Math.min(Math.max(x, x1 + rad), x2 - rad);
  const cy = Math.min(Math.max(y, y1 + rad), y2 - rad);
  return (x - cx) ** 2 + (y - cy) ** 2 <= rad * rad;
}

function solid(size, rgb) {
  const px = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) paint(px, i * 4, rgb);
  return px;
}

// paints the wallet into a buffer; bg=null → transparent backdrop
function wallet(size, { bg = BG, round = false, scale = 1 } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const w = size * 0.62 * scale;
  const h = size * 0.4 * scale;
  const x1 = cx - w / 2;
  const x2 = cx + w / 2;
  const y1 = size / 2 - h * 0.4;
  const y2 = y1 + h;
  const card = {
    x1: x1 + w * 0.14,
    x2: x1 + w * 0.68,
    y1: y1 - size * 0.1 * scale,
    y2: y1 + size * 0.04 * scale,
  };
  const pocket = { x1: x2 - w * 0.3, x2, y1: y1 + h * 0.26, y2: y1 + h * 0.74 };
  const clasp = {
    cx: pocket.x1 + (pocket.x2 - pocket.x1) * 0.42,
    cy: (pocket.y1 + pocket.y2) / 2,
    r: h * 0.11,
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (round && !inRound(x, y, 0, 0, size - 1, size - 1, size * 0.22)) {
        paint(px, i, [0, 0, 0], 0);
        continue;
      }
      let col = null;
      if (inRound(x, y, card.x1, card.y1, card.x2, card.y2, size * 0.03 * scale))
        col = CARD;
      if (inRound(x, y, x1, y1, x2, y2, h * 0.18)) col = FG;
      if (
        inRound(x, y, pocket.x1, pocket.y1, pocket.x2, pocket.y2, h * 0.12)
      )
        col = DARK;
      if ((x - clasp.cx) ** 2 + (y - clasp.cy) ** 2 <= clasp.r ** 2)
        col = FG;
      if (col) paint(px, i, col);
      else if (bg) paint(px, i, bg);
      // else stays transparent
    }
  }
  return px;
}

// solid-color canvas with the wallet drawn centered at `scale`
function splash(size, bgColor, iconScale) {
  const px = Buffer.alloc(size * size * 4);
  for (let i = 0; i < size * size; i++) paint(px, i * 4, bgColor);
  const iconSize = Math.round(size * iconScale);
  const icon = wallet(iconSize, { bg: null });
  const off = Math.round((size - iconSize) / 2);
  for (let y = 0; y < iconSize; y++) {
    for (let x = 0; x < iconSize; x++) {
      const si = (y * iconSize + x) * 4;
      if (icon[si + 3] === 0) continue;
      const di = ((y + off) * size + x + off) * 4;
      icon.copy(px, di, si, si + 4);
    }
  }
  return px;
}

const targets = [
  ['icon-only.png', encodePNG(1024, 1024, wallet(1024, { bg: BG, round: true }))],
  [
    'icon-foreground.png',
    encodePNG(1024, 1024, wallet(1024, { bg: null, scale: 0.8 })),
  ],
  ['icon-background.png', encodePNG(1024, 1024, solid(1024, BG))],
  ['splash.png', encodePNG(2732, 2732, splash(2732, BG, 0.35))],
  ['splash-dark.png', encodePNG(2732, 2732, splash(2732, NIGHT, 0.35))],
];

for (const [name, buf] of targets) {
  fs.writeFileSync(path.join(outDir, name), buf);
  console.log('wrote', name, buf.length, 'bytes');
}
