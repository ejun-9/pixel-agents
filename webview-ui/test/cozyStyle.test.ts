import { describe, expect, it } from 'vitest';

import { cozySheet } from '../src/characters/cozyStyle.js';
import { SHEET_H, SHEET_W } from '../src/characters/sheet.js';

const blank = () => new Uint8ClampedArray(SHEET_W * SHEET_H * 4);
const put = (s: Uint8ClampedArray, x: number, y: number, rgb: [number, number, number]) => {
  const i = (y * SHEET_W + x) * 4;
  s[i] = rgb[0];
  s[i + 1] = rgb[1];
  s[i + 2] = rgb[2];
  s[i + 3] = 255;
};
const get = (s: Uint8ClampedArray, x: number, y: number) => {
  const i = (y * SHEET_W + x) * 4;
  return [s[i], s[i + 1], s[i + 2], s[i + 3]];
};

describe('cozySheet', () => {
  it('turns a black outline into a dark shade of the colour beside it', () => {
    const sheet = blank();
    put(sheet, 4, 4, [0, 0, 0]);
    put(sheet, 5, 4, [40, 90, 200]);
    const out = cozySheet(sheet);
    const [r, g, b] = get(out, 4, 4);
    expect(r + g + b).toBeGreaterThan(0); // no longer black
    expect(b).toBeGreaterThan(r - 10); // still leans to the blue it borders, warmed
  });

  it('leaves transparency alone and never touches the input', () => {
    const sheet = blank();
    put(sheet, 1, 1, [200, 30, 30]);
    const copy = new Uint8ClampedArray(sheet);
    const out = cozySheet(sheet);
    expect(sheet).toEqual(copy);
    expect(get(out, 0, 0)[3]).toBe(0);
    expect(get(out, 1, 1)[3]).toBe(255);
  });

  it('softens a loud colour', () => {
    const sheet = blank();
    put(sheet, 2, 2, [230, 20, 20]);
    const [r, g] = get(cozySheet(sheet), 2, 2);
    expect(r - g).toBeLessThan(210);
  });

  it('never borrows colour across a cell edge', () => {
    const sheet = blank();
    put(sheet, 15, 0, [0, 0, 0]); // last column of cell 0
    put(sheet, 16, 0, [250, 250, 0]); // first column of cell 1
    const [r, g, b] = get(cozySheet(sheet), 15, 0);
    expect([r, g, b]).toEqual([44, 30, 32]); // the lifted fallback, not a yellow shade
  });
});
