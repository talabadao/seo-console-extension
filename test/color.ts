import {
  parseColor,
  rgbToHex,
  formatRgb,
  formatOklch,
  rgbToOklch,
  oklchToRgb,
  tonalScale,
  isLight,
  SCALE_STEPS,
} from '../lib/color';

const checks: [string, boolean][] = [];
const ok = (name: string, cond: boolean) => checks.push([name, cond]);
const near = (a: number, b: number, eps = 2) => Math.abs(a - b) <= eps;

// ── parsing ──
const c = parseColor('#152a41');
ok('parse #hex → rgb', !!c && c.r === 21 && c.g === 42 && c.b === 65);
ok('parse rgb()', (() => { const p = parseColor('rgb(68, 76, 94)'); return !!p && p.r === 68 && p.g === 76 && p.b === 94; })());
ok('parse rgba() alpha', (() => { const p = parseColor('rgba(10, 20, 30, 0.5)'); return !!p && p.a === 0.5; })());
ok('parse #rgb shorthand', (() => { const p = parseColor('#0af'); return !!p && p.r === 0 && p.g === 170 && p.b === 255; })());
ok('parse garbage → null', parseColor('not-a-color') === null);

// ── hex formatting ──
ok('rgbToHex', rgbToHex({ r: 21, g: 42, b: 65, a: 1 }) === '#152a41');
ok('rgbToHex alpha', rgbToHex({ r: 255, g: 0, b: 0, a: 0.5 }).length === 9);
ok('formatRgb', formatRgb({ r: 21, g: 42, b: 65, a: 1 }) === 'rgb(21, 42, 65)');

// ── OKLCH ──
const white = rgbToOklch({ r: 255, g: 255, b: 255, a: 1 });
const black = rgbToOklch({ r: 0, g: 0, b: 0, a: 1 });
ok('white → L≈1', near(white.l, 1, 0.01));
ok('black → L≈0', near(black.l, 0, 0.01));
ok('white chroma ≈ 0', white.c < 0.001);

// known value from the screenshot: #152a41 ≈ oklch(28% 0.051 252)
const navy = rgbToOklch({ r: 21, g: 42, b: 65, a: 1 });
ok('#152a41 L ≈ 28%', near(navy.l * 100, 28, 1.5));
ok('#152a41 hue ≈ 252', near(navy.h, 252, 3));
ok('formatOklch shape', /^oklch\(\d/.test(formatOklch(navy)));

// round-trip sRGB → OKLCH → sRGB
let roundOk = true;
for (const hex of ['#152a41', '#ff2d8a', '#14b8a6', '#808080', '#123456', '#abcdef']) {
  const rgb = parseColor(hex)!;
  const back = oklchToRgb(rgbToOklch(rgb));
  if (!near(back.r, rgb.r) || !near(back.g, rgb.g) || !near(back.b, rgb.b)) roundOk = false;
}
ok('OKLCH round-trip within ±2', roundOk);

// ── tonal scale ──
const scale = tonalScale({ r: 21, g: 42, b: 65, a: 1 });
ok('scale has 11 steps', scale.length === 11 && scale.length === SCALE_STEPS.length);
ok('scale all valid hex', scale.every((s) => /^#[0-9a-f]{6}$/.test(s.hex)));
ok('scale light → dark', isLight(parseColor(scale[0]!.hex)!) && !isLight(parseColor(scale[10]!.hex)!));
ok('scale 50 lighter than 950', (() => {
  const l0 = rgbToOklch(parseColor(scale[0]!.hex)!).l;
  const l10 = rgbToOklch(parseColor(scale[10]!.hex)!).l;
  return l0 > l10;
})());

let pass = 0;
for (const [name, cond] of checks) {
  console.log(`${cond ? '  ✓' : '  ✗ FAIL'}  ${name}`);
  if (cond) pass++;
}
console.log(`\n${pass}/${checks.length} checks passed`);
if (pass !== checks.length) throw new Error(`${checks.length - pass} colour check(s) failed`);
