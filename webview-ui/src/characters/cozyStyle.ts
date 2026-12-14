/**
 * The office's cozy character style: a pass over a composed 128x96 sheet that
 * softens the art without redrawing it. Hard near-black outlines become a deep
 * shade of the colour they border (a "selective outline"), so a figure reads
 * by its own colours instead of a black line; deep shadows warm toward brown;
 * loud clothes lose a little saturation. DOM-free, pure: same sheet in, same
 * sheet out, so callers can cache by sheet.
 */

import { SHEET_H, SHEET_W } from './sheet.js';

const CELL_W = 16;
const CELL_H = 32;
/** Opaque enough to be part of the figure (the sheet's alpha threshold). */
const OPAQUE = 2;
/** Below this luminance (0..1) a pixel counts as line art. */
const LINE_LUMA = 0.13;
/** How dark an outline is next to the colour it borders (0 = black, 1 = the colour). */
const OUTLINE_SHADE = 0.5;
/** The outline's warm cast, mixed in at OUTLINE_WARM_MIX: a deep cocoa. */
const OUTLINE_WARM: [number, number, number] = [58, 34, 30];
const OUTLINE_WARM_MIX = 0.35;
/** Line art with no coloured neighbour (inside black hair, a black dress): lifted to this. */
const LINE_FALLBACK: [number, number, number] = [44, 30, 32];
/** Saturation above this is toned down by SATURATION_SOFTEN of the excess. */
const SATURATION_KNEE = 0.45;
const SATURATION_SOFTEN = 0.35;
/** Shadows (lightness below this) lean toward warm brown by up to SHADOW_WARM_MIX. */
const SHADOW_LIGHTNESS = 0.4;
const SHADOW_WARM_MIX = 0.22;
const SHADOW_WARM: [number, number, number] = [92, 58, 48];

const luma = (r: number, g: number, b: number) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  const hn = h / 360;
  return [hue(hn + 1 / 3) * 255, hue(hn) * 255, hue(hn - 1 / 3) * 255];
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** One fill pixel graded: loud colours softened, deep shadows warmed. */
function grade(r: number, g: number, b: number): [number, number, number] {
  const [h, s, l] = rgbToHsl(r, g, b);
  const soft = s > SATURATION_KNEE ? s - (s - SATURATION_KNEE) * SATURATION_SOFTEN : s;
  let [nr, ng, nb] = hslToRgb(h, soft, l);
  if (l < SHADOW_LIGHTNESS) {
    const t = SHADOW_WARM_MIX * (1 - l / SHADOW_LIGHTNESS);
    nr = mix(nr, SHADOW_WARM[0], t);
    ng = mix(ng, SHADOW_WARM[1], t);
    nb = mix(nb, SHADOW_WARM[2], t);
  }
  return [nr, ng, nb];
}

/** The sheet in the cozy style (a new buffer; the input is left alone). */
export function cozySheet(sheet: Uint8ClampedArray): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sheet);
  const at = (x: number, y: number) => (y * SHEET_W + x) * 4;
  for (let y = 0; y < SHEET_H; y++) {
    for (let x = 0; x < SHEET_W; x++) {
      const i = at(x, y);
      if (sheet[i + 3] < OPAQUE) continue;
      const r = sheet[i];
      const g = sheet[i + 1];
      const b = sheet[i + 2];
      if (luma(r, g, b) >= LINE_LUMA) {
        const [nr, ng, nb] = grade(r, g, b);
        out[i] = nr;
        out[i + 1] = ng;
        out[i + 2] = nb;
        continue;
      }
      // Line art: shade it from the coloured pixels it borders, within its own cell.
      const cx = x - (x % CELL_W);
      const cy = y - (y % CELL_H);
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let n = 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < cx || nx >= cx + CELL_W || ny < cy || ny >= cy + CELL_H) continue;
        const j = at(nx, ny);
        if (sheet[j + 3] < OPAQUE) continue;
        if (luma(sheet[j], sheet[j + 1], sheet[j + 2]) < LINE_LUMA) continue;
        const [gr, gg, gb] = grade(sheet[j], sheet[j + 1], sheet[j + 2]);
        sr += gr;
        sg += gg;
        sb += gb;
        n++;
      }
      let line: [number, number, number];
      if (n === 0) {
        line = LINE_FALLBACK;
      } else {
        line = [
          mix((sr / n) * OUTLINE_SHADE, OUTLINE_WARM[0], OUTLINE_WARM_MIX),
          mix((sg / n) * OUTLINE_SHADE, OUTLINE_WARM[1], OUTLINE_WARM_MIX),
          mix((sb / n) * OUTLINE_SHADE, OUTLINE_WARM[2], OUTLINE_WARM_MIX),
        ];
      }
      out[i] = line[0];
      out[i + 1] = line[1];
      out[i + 2] = line[2];
    }
  }
  return out;
}
