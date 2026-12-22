import { inflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const CREAM = [0xcf, 0xc6, 0xb4];

interface Raster {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  rgb: Buffer;
}

function readPng(file: string): Raster {
  const buf = readFileSync(file);
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * 3;
  const rgb = Buffer.alloc(width * height * 3);
  let cursor = 0;
  for (let y = 0; y < height; y++) {
    expect(raw[cursor]).toBe(0);
    cursor += 1;
    raw.copy(rgb, y * stride, cursor, cursor + stride);
    cursor += stride;
  }
  return { width, height, bitDepth, colorType, rgb };
}

function pixel(raster: Raster, x: number, y: number): number[] {
  const i = (y * raster.width + x) * 3;
  return [raster.rgb[i], raster.rgb[i + 1], raster.rgb[i + 2]];
}

/** Diameter of the smallest circle, centered on the icon, that contains every lit pixel. */
function litDiameterFraction(raster: Raster): number {
  const cx = raster.width / 2;
  const cy = raster.height / 2;
  let maxR = 0;
  for (let y = 0; y < raster.height; y++) {
    for (let x = 0; x < raster.width; x++) {
      const i = (y * raster.width + x) * 3;
      if (raster.rgb[i] === 0 && raster.rgb[i + 1] === 0 && raster.rgb[i + 2] === 0) continue;
      const dist = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (dist > maxR) maxR = dist;
    }
  }
  return (maxR * 2) / raster.width;
}

describe('home screen icons', () => {
  it('points Apple and the manifest at opaque crescent PNGs', () => {
    expect(readFileSync('index.html', 'utf8')).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png" />',
    );
    expect(readFileSync('soil/index.html', 'utf8')).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="../apple-touch-icon.png" />',
    );
    const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as {
      icons: { src: string; sizes: string; type: string; purpose: string }[];
    };
    expect(manifest.icons).toEqual([
      { src: './icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: './icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: './icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: './favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ]);
  });

  it.each([
    ['public/apple-touch-icon.png', 180, false],
    ['public/icon-192.png', 192, false],
    ['public/icon-512.png', 512, false],
    ['public/icon-maskable-512.png', 512, true],
  ])('%s is an opaque #000 square with the cream crescent', (file, size, maskable) => {
    const raster = readPng(file);
    expect(raster.width).toBe(size);
    expect(raster.height).toBe(size);
    expect(raster.bitDepth).toBe(8);
    expect(raster.colorType).toBe(2);

    for (const [x, y] of [
      [0, 0],
      [size - 1, 0],
      [0, size - 1],
      [size - 1, size - 1],
    ] as const) {
      expect(pixel(raster, x, y)).toEqual([0, 0, 0]);
    }

    expect(pixel(raster, size / 2, size / 2)).toEqual([0, 0, 0]);
    expect(pixel(raster, Math.round(size * 0.3), size / 2)).toEqual(CREAM);

    const span = litDiameterFraction(raster);
    if (maskable) {
      expect(span).toBeGreaterThan(0.6);
      expect(span).toBeLessThan(0.7);
    } else {
      expect(span).toBeGreaterThan(0.66);
      expect(span).toBeLessThan(0.72);
    }
  });
});
