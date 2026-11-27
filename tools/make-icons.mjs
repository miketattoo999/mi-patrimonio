// Dibuja los iconos (un quesito de colores) sin depender de ninguna librería.

import { mkdirSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const SAMPLES = 4;
const FROM = [29, 79, 191];
const TO = [163, 52, 127];
const SEGMENTS = [
  { until: 0.4, color: [255, 255, 255] },
  { until: 0.66, color: [255, 190, 46] },
  { until: 0.85, color: [61, 221, 151] },
  { until: 1, color: [255, 126, 95] },
];

function colorAt(x, y) {
  const mix = (x + y) / 2;
  const background = FROM.map((value, i) => value + (TO[i] - value) * mix);
  const dx = x - 0.5;
  const dy = y - 0.5;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.17 || distance > 0.34) return background;
  const turn = (Math.atan2(dx, -dy) / (Math.PI * 2) + 1) % 1;
  // Separación entre porciones.
  const gap = 0.007 / distance / (Math.PI * 2);
  const edges = [0, ...SEGMENTS.map((segment) => segment.until)];
  if (edges.some((edge) => Math.abs(turn - edge) < gap)) return background;
  return SEGMENTS.find((segment) => turn <= segment.until).color;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const check = Buffer.alloc(4);
  check.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, check]);
}

function png(size) {
  const rows = Buffer.alloc(size * (size * 3 + 1));
  let offset = 0;
  for (let py = 0; py < size; py += 1) {
    offset += 1; // filtro de fila: ninguno
    for (let px = 0; px < size; px += 1) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < SAMPLES; sy += 1) {
        for (let sx = 0; sx < SAMPLES; sx += 1) {
          const color = colorAt(
            (px + (sx + 0.5) / SAMPLES) / size,
            (py + (sy + 0.5) / SAMPLES) / size,
          );
          color.forEach((value, i) => (sum[i] += value));
        }
      }
      for (const value of sum) rows[offset++] = Math.round(value / SAMPLES ** 2);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, color RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const folder = new URL('../icons/', import.meta.url);
mkdirSync(folder, { recursive: true });
for (const size of [180, 192, 512]) {
  writeFileSync(new URL(`icon-${size}.png`, folder), png(size));
  console.log(`icon-${size}.png`);
}
