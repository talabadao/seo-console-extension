// Color utilities shared by the Inspector and the Color Eyedropper.
// sRGB <-> OKLab/OKLCH per Björn Ottosson (https://bottosson.github.io/posts/oklab/).

export interface Rgb {
  r: number; // 0..255
  g: number;
  b: number;
  a: number; // 0..1
}

export interface Oklch {
  l: number; // 0..1
  c: number; // chroma
  h: number; // 0..360 degrees
}

// ── Parsing / formatting ────────────────────────────────────────────────────

/** Parse "#rgb", "#rrggbb", "#rrggbbaa", "rgb(...)", "rgba(...)". Returns null if not parseable. */
export function parseColor(input: string): Rgb | null {
  const s = input.trim().toLowerCase();
  if (s.startsWith('#')) return parseHex(s);
  const m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m && m[1]) {
    const parts = m[1].split(/[,/\s]+/).filter(Boolean);
    if (parts.length >= 3) {
      const r = num(parts[0]!);
      const g = num(parts[1]!);
      const b = num(parts[2]!);
      const a = parts[3] != null ? alpha(parts[3]) : 1;
      if (r != null && g != null && b != null) return { r, g, b, a };
    }
  }
  return null;
}

function parseHex(s: string): Rgb | null {
  let hex = s.slice(1);
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  if (hex.length !== 6 && hex.length !== 8) return null;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
  if ([r, g, b].some(Number.isNaN)) return null;
  return { r, g, b, a };
}

function num(v: string): number | null {
  if (v.endsWith('%')) {
    const p = parseFloat(v);
    return Number.isNaN(p) ? null : Math.round((p / 100) * 255);
  }
  const n = parseFloat(v);
  return Number.isNaN(n) ? null : Math.round(n);
}

function alpha(v: string): number {
  if (v.endsWith('%')) return clamp01(parseFloat(v) / 100);
  return clamp01(parseFloat(v));
}

export function rgbToHex({ r, g, b, a }: Rgb): string {
  const h = (n: number) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');
  const base = `#${h(r)}${h(g)}${h(b)}`;
  return a < 1 ? `${base}${h(a * 255)}` : base;
}

export function formatRgb({ r, g, b, a }: Rgb): string {
  const R = Math.round(r);
  const G = Math.round(g);
  const B = Math.round(b);
  return a < 1 ? `rgba(${R}, ${G}, ${B}, ${round(a, 2)})` : `rgb(${R}, ${G}, ${B})`;
}

export function formatOklch({ l, c, h }: Oklch, a = 1): string {
  const L = `${round(l * 100, 1)}%`;
  const C = round(c, 3);
  const H = round(h, 1);
  const base = `oklch(${L} ${C} ${H})`;
  return a < 1 ? `oklch(${L} ${C} ${H} / ${round(a, 2)})` : base;
}

// ── sRGB <-> OKLCH ──────────────────────────────────────────────────────────

function srgbToLinear(c: number): number {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}
function linearToSrgb(x: number): number {
  const v = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  return clamp(Math.round(v * 255), 0, 255);
}

export function rgbToOklch({ r, g, b }: Rgb): Oklch {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
  const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
  const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

  const c = Math.hypot(a, bb);
  let h = (Math.atan2(bb, a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: L, c, h };
}

export function oklchToRgb({ l: L, c: C, h: H }: Oklch, a = 1): Rgb {
  const hr = (H * Math.PI) / 180;
  const a_ = C * Math.cos(hr);
  const b_ = C * Math.sin(hr);

  const l_ = L + 0.3963377774 * a_ + 0.2158037573 * b_;
  const m_ = L - 0.1055613458 * a_ - 0.0638541728 * b_;
  const s_ = L - 0.0894841775 * a_ - 1.291485548 * b_;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  return { r: linearToSrgb(lr), g: linearToSrgb(lg), b: linearToSrgb(lb), a };
}

// ── Tonal scale (50..950), like a design-system ramp ────────────────────────

export const SCALE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

// Target OKLCH lightness per step — light at 50, dark at 950.
const SCALE_L = [0.97, 0.93, 0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38, 0.3, 0.24];

export interface Swatch {
  step: number;
  hex: string;
}

/** Build an 11-step tonal ramp from a base color, preserving hue. */
export function tonalScale(base: Rgb): Swatch[] {
  const { c, h } = rgbToOklch(base);
  return SCALE_STEPS.map((step, i) => {
    const l = SCALE_L[i]!;
    // Pull chroma toward 0 at the extremes so steps stay in gamut.
    const falloff = clamp(1 - Math.abs(l - 0.6) * 0.85, 0.2, 1);
    const swatch = oklchToRgb({ l, c: c * falloff, h });
    return { step, hex: rgbToHex({ ...swatch, a: 1 }) };
  });
}

/** True when text on this background should be dark (background is light). */
export function isLight(rgb: Rgb): boolean {
  return rgbToOklch(rgb).l > 0.6;
}

// ── small helpers ────────────────────────────────────────────────────────────
function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}
function clamp01(n: number): number {
  return clamp(n, 0, 1);
}
function round(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}
