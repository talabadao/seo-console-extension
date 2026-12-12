// Screenshot orchestration (runs in the side panel, which can call
// chrome.tabs.captureVisibleTab). Visible area, full page (scroll + stitch)
// and a drag-selected region. Each capture RETURNS the image (device pixels)
// for the editor overlay to annotate, copy or download — nothing is auto-saved.

import { MSG } from '@/lib/messaging';
import type { CaptureMetrics, Rect } from '@/lib/collectors/capture';

const MAX_CANVAS_PX = 32000; // Chrome's per-dimension canvas limit is 32767.
const CAPTURE_DELAY = 550; // captureVisibleTab is rate-limited to ~2/sec.

export type Progress = (done: number, total: number) => void;

/** A finished capture, in real device pixels, ready for the editor. */
export interface CaptureResult {
  dataUrl: string;
  width: number;
  height: number;
  /** Suggested filename kind, pass to name(): 'visible' | 'area' | 'fullpage' | 'fullpage-clamped'. */
  kind: string;
}

export async function captureVisibleArea(tab: chrome.tabs.Tab): Promise<CaptureResult> {
  const dataUrl = await grab(tab.windowId);
  const img = await loadImage(dataUrl);
  return { dataUrl, width: img.naturalWidth, height: img.naturalHeight, kind: 'visible' };
}

export async function captureSelectedArea(tab: chrome.tabs.Tab): Promise<CaptureResult | null> {
  const rect = (await sendTab<Rect | null>(tab.id!, { type: MSG.CAPTURE_AREA })) ?? null;
  if (!rect) return null;
  const metrics = await sendTab<CaptureMetrics>(tab.id!, { type: MSG.CAPTURE_METRICS });
  const dpr = metrics?.dpr ?? 1;
  const dataUrl = await grab(tab.windowId);
  const img = await loadImage(dataUrl);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(rect.w * dpr);
  canvas.height = Math.round(rect.h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, rect.x * dpr, rect.y * dpr, rect.w * dpr, rect.h * dpr, 0, 0, canvas.width, canvas.height);
  return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height, kind: 'area' };
}

export async function captureFullPage(tab: chrome.tabs.Tab, onProgress?: Progress): Promise<CaptureResult> {
  const tabId = tab.id!;
  const m = await sendTab<CaptureMetrics>(tabId, { type: MSG.CAPTURE_METRICS });
  if (!m) throw new Error('Could not read page size.');

  const dpr = m.dpr;
  const vw = m.clientWidth;
  const vh = m.clientHeight;
  const total = m.scrollHeight;

  let canvasH = Math.round(total * dpr);
  let clampedTo = 0;
  if (canvasH > MAX_CANVAS_PX) {
    canvasH = MAX_CANVAS_PX;
    clampedTo = Math.floor(MAX_CANVAS_PX / dpr);
  }
  const limitHeight = clampedTo || total;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vw * dpr);
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d')!;

  // Build the list of y offsets (last tile snaps to the bottom).
  const ys: number[] = [];
  for (let y = 0; y < limitHeight; y += vh) ys.push(Math.min(y, Math.max(0, limitHeight - vh)));
  const uniqueYs = [...new Set(ys)];

  try {
    for (let i = 0; i < uniqueYs.length; i++) {
      const target = uniqueYs[i]!;
      const pos = await sendTab<{ x: number; y: number }>(tabId, { type: MSG.CAPTURE_SCROLL, x: 0, y: target });
      if (i === 1) await sendTab(tabId, { type: MSG.CAPTURE_SET_FIXED, hidden: true }); // keep fixed UI only on tile 0
      await delay(CAPTURE_DELAY);
      const dataUrl = await grab(tab.windowId);
      const img = await loadImage(dataUrl);
      const drawY = Math.round((pos?.y ?? target) * dpr);
      ctx.drawImage(img, 0, drawY);
      onProgress?.(i + 1, uniqueYs.length);
    }
  } finally {
    await sendTab(tabId, { type: MSG.CAPTURE_SET_FIXED, hidden: false });
    await sendTab(tabId, { type: MSG.CAPTURE_SCROLL, x: m.scrollX, y: m.scrollY });
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: canvas.width,
    height: canvas.height,
    kind: clampedTo ? 'fullpage-clamped' : 'fullpage',
  };
}

// ── helpers ──────────────────────────────────────────────────────────────────

function grab(windowId: number): Promise<string> {
  return chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
}

async function sendTab<T>(tabId: number, msg: unknown): Promise<T | null> {
  try {
    return (await chrome.tabs.sendMessage(tabId, msg)) as T;
  } catch {
    return null;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = src;
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Build a suggested download filename for a capture. Exported so the editor can reuse it. */
export function name(url: string | undefined, kind: string): string {
  let host = 'page';
  try {
    if (url) host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    /* keep default */
  }
  const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return `seo-console-${host}-${kind}-${ts}.png`;
}
