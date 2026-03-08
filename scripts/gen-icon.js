#!/usr/bin/env node
'use strict';

/**
 * Generate assets/icon.ico for DeskReminder.
 * No external dependencies — uses only Node built-ins (zlib, fs, path).
 * Design: green rounded square (#207a5d) + white "R" letter.
 */

const zlib = require('zlib');
const fs   = require('fs');
const path = require('path');

// ---- CRC32 ----------------------------------------------------------------
const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- PNG builder ----------------------------------------------------------
function pngChunk(type, data) {
  const tBuf = Buffer.from(type, 'ascii');
  const len  = Buffer.allocUnsafe(4);
  const crcV = Buffer.allocUnsafe(4);
  len.writeUInt32BE(data.length);
  crcV.writeUInt32BE(crc32(Buffer.concat([tBuf, data])));
  return Buffer.concat([len, tBuf, data, crcV]);
}

function makePng(size, pixels) {
  const rows = [];
  for (let y = 0; y < size; y++) {
    rows.push(0); // filter byte: None
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      rows.push(pixels[i], pixels[i+1], pixels[i+2], pixels[i+3]);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const sig  = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(Buffer.from(rows), { level: 9 });
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

// ---- Icon drawing ---------------------------------------------------------
const BG = [32, 122, 93, 255];   // #207a5d accent green
const FG = [255, 255, 255, 255]; // white

function drawIcon(size) {
  const pixels = new Uint8Array(size * size * 4);

  function setPixel(x, y, color) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const i = (y * size + x) * 4;
    pixels[i] = color[0]; pixels[i+1] = color[1];
    pixels[i+2] = color[2]; pixels[i+3] = color[3];
  }

  function fillRect(x1, y1, x2, y2, color) {
    for (let y = Math.round(y1); y <= Math.round(y2); y++)
      for (let x = Math.round(x1); x <= Math.round(x2); x++)
        setPixel(x, y, color);
  }

  // Rounded square background
  const r = size / 2;
  const cr = r * 0.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.max(0, Math.abs(x - r + 0.5) - (r - cr));
      const dy = Math.max(0, Math.abs(y - r + 0.5) - (r - cr));
      if (dx * dx + dy * dy <= cr * cr) {
        const i = (y * size + x) * 4;
        pixels[i] = BG[0]; pixels[i+1] = BG[1]; pixels[i+2] = BG[2]; pixels[i+3] = BG[3];
      }
    }
  }

  // White "R" letter
  const sw  = Math.max(1, Math.round(size * 0.1));  // stroke width
  const lx  = Math.round(size * 0.22);               // letter left edge
  const ly  = Math.round(size * 0.2);                // letter top
  const lw  = Math.round(size * 0.55);               // letter width
  const lh  = Math.round(size * 0.6);                // letter height
  const mh  = Math.round(lh * 0.45);                 // bowl midpoint

  fillRect(lx, ly, lx + sw, ly + lh, FG);                         // vertical bar
  fillRect(lx, ly, lx + lw - sw, ly + sw, FG);                    // top bar
  fillRect(lx + lw - sw, ly, lx + lw, ly + mh + sw, FG);          // right side of bowl
  fillRect(lx, ly + mh, lx + lw - sw, ly + mh + sw, FG);          // middle bar

  // Diagonal leg
  const lx1 = lx + Math.round(lw * 0.4), ly1 = ly + mh;
  const lx2 = lx + lw,                   ly2 = ly + lh;
  const steps = Math.max(Math.abs(lx2 - lx1), Math.abs(ly2 - ly1));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = lx1 + t * (lx2 - lx1);
    const cy = ly1 + t * (ly2 - ly1);
    fillRect(cx - sw / 2, cy - sw / 2, cx + sw / 2, cy + sw / 2, FG);
  }

  return pixels;
}

// ---- ICO builder ----------------------------------------------------------
function makeIco(entries) {
  const n = entries.length;
  let offset = 6 + 16 * n;

  const dir = Buffer.alloc(6);
  dir.writeUInt16LE(0, 0);
  dir.writeUInt16LE(1, 2);
  dir.writeUInt16LE(n, 4);

  const entryBufs = entries.map(({ size, pngBuf }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e[2] = 0; e[3] = 0;
    e.writeUInt16LE(1,  4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngBuf.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += pngBuf.length;
    return e;
  });

  return Buffer.concat([dir, ...entryBufs, ...entries.map(e => e.pngBuf)]);
}

// ---- Main -----------------------------------------------------------------
const assetsDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

const entries = [256, 48, 32, 16].map(size => ({
  size,
  pngBuf: makePng(size, drawIcon(size))
}));

const ico = makeIco(entries);
const out = path.join(assetsDir, 'icon.ico');
fs.writeFileSync(out, ico);
console.log(`icon generated: ${out} (${(ico.length / 1024).toFixed(1)} KB)`);
