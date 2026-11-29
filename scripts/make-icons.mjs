// توليد أيقونات PWA (PNG) برمجياً — لا حاجة لأدوات خارجية
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** يرسم مربعاً بحواف دائرية + فنجان بسيط */
function icon(size, maskable) {
  const px = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const r = size * (maskable ? 0.5 : 0.28); // maskable: يملأ مساحة أكبر
  const ink = [0x2b, 0x2a, 0x27];
  const bg = [0xf6, 0xf4, 0xef];
  const accent = [0x8a, 0x5a, 0x2b];

  const set = (x, y, c) => {
    const i = (y * size + x) * 4;
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
    px[i + 3] = 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const inside = dx * dx + dy * dy <= r * r;
      if (!inside) continue;
      set(x, y, bg);
    }
  }

  // الفنجان: جسم بيضاوي
  const cw = size * 0.3;
  const ch = size * 0.24;
  for (let y = Math.floor(cy - ch * 0.2); y < cy + ch; y++) {
    for (let x = Math.floor(cx - cw); x < cx + cw * 0.55; x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const nx = (x - (cx - cw * 0.22)) / cw;
      const ny = (y - (cy + ch * 0.35)) / ch;
      if (nx * nx + ny * ny <= 1) set(x, y, ink);
    }
  }
  // المقبض
  for (let y = Math.floor(cy - ch * 0.05); y < cy + ch * 0.4; y++) {
    for (let x = Math.floor(cx + cw * 0.4); x < cx + cw * 0.85; x++) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const nx = (x - (cx + cw * 0.62)) / (cw * 0.24);
      const ny = (y - (cy + ch * 0.18)) / (ch * 0.24);
      const d = nx * nx + ny * ny;
      if (d <= 1 && d >= 0.35) set(x, y, ink);
    }
  }
  // البخار
  for (let i = 0; i < 3; i++) {
    const bx = cx - cw * 0.5 + i * cw * 0.5;
    for (let y = Math.floor(cy - ch * 1.1); y < cy - ch * 0.35; y++) {
      for (let x = Math.floor(bx - 2); x <= bx + 2; x++) {
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        if ((x + y) % 3 === 0) set(x, y, accent);
      }
    }
  }

  // PNG: signature + IHDR + IDAT + IEND
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter none
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', icon(192, false));
writeFileSync('public/icons/icon-512.png', icon(512, false));
writeFileSync('public/icons/icon-maskable-512.png', icon(512, true));
console.log('icons written to public/icons');
