// Content-script side of the screenshot tools. The side panel drives capture
// (it owns chrome.tabs.captureVisibleTab); this module just reports page
// geometry, scrolls on request, hides fixed/sticky elements so they don't
// repeat on every stitched tile, and runs the drag-to-select overlay.

export interface CaptureMetrics {
  scrollWidth: number;
  scrollHeight: number;
  clientWidth: number;
  clientHeight: number;
  dpr: number;
  scrollX: number;
  scrollY: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function captureMetrics(): CaptureMetrics {
  const de = document.documentElement;
  const body = document.body;
  return {
    scrollWidth: Math.max(de.scrollWidth, body?.scrollWidth ?? 0, de.clientWidth),
    scrollHeight: Math.max(de.scrollHeight, body?.scrollHeight ?? 0, de.clientHeight),
    clientWidth: de.clientWidth,
    clientHeight: de.clientHeight,
    dpr: window.devicePixelRatio || 1,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
  };
}

export function captureScroll(x: number, y: number): { x: number; y: number } {
  window.scrollTo(x, y);
  return { x: window.scrollX, y: window.scrollY };
}

let hiddenFixed: { el: HTMLElement; prev: string }[] = [];

/** Hide (or restore) position:fixed / sticky elements during a full-page capture. */
export function setFixedHidden(hidden: boolean): void {
  if (hidden) {
    if (hiddenFixed.length) return;
    const all = document.body ? document.body.querySelectorAll<HTMLElement>('*') : [];
    for (const el of Array.from(all)) {
      const pos = getComputedStyle(el).position;
      if (pos === 'fixed' || pos === 'sticky') {
        hiddenFixed.push({ el, prev: el.style.visibility });
        el.style.visibility = 'hidden';
      }
    }
  } else {
    for (const { el, prev } of hiddenFixed) el.style.visibility = prev;
    hiddenFixed = [];
  }
}

/** Drag-to-select a region. Resolves with a viewport-space rect, or null if cancelled. */
export function selectArea(): Promise<Rect | null> {
  return new Promise((resolve) => {
    const root = document.createElement('div');
    Object.assign(root.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      cursor: 'crosshair',
      background: 'rgba(15,23,42,0.28)',
    } as Partial<CSSStyleDeclaration>);

    const box = document.createElement('div');
    Object.assign(box.style, {
      position: 'fixed',
      border: '1.5px dashed #2563eb',
      background: 'rgba(37,99,235,0.12)',
      display: 'none',
      pointerEvents: 'none',
    } as Partial<CSSStyleDeclaration>);

    const hint = document.createElement('div');
    Object.assign(hint.style, {
      position: 'fixed',
      top: '12px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '5px 12px',
      borderRadius: '999px',
      background: '#0d1117',
      color: '#fff',
      font: '600 12px/1.4 ui-sans-serif, system-ui, sans-serif',
      pointerEvents: 'none',
    } as Partial<CSSStyleDeclaration>);
    hint.textContent = 'Drag to select an area — Esc to cancel';

    root.appendChild(box);
    root.appendChild(hint);
    (document.documentElement || document.body).appendChild(root);

    let sx = 0;
    let sy = 0;
    let dragging = false;

    const cleanup = () => {
      root.remove();
      document.removeEventListener('keydown', onKey, true);
    };
    const finish = (rect: Rect | null) => {
      cleanup();
      resolve(rect && rect.w > 3 && rect.h > 3 ? rect : null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finish(null);
      }
    };

    root.addEventListener('mousedown', (e) => {
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      Object.assign(box.style, { display: 'block', left: `${sx}px`, top: `${sy}px`, width: '0', height: '0' });
      e.preventDefault();
    });
    root.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const x = Math.min(sx, e.clientX);
      const y = Math.min(sy, e.clientY);
      Object.assign(box.style, {
        left: `${x}px`,
        top: `${y}px`,
        width: `${Math.abs(e.clientX - sx)}px`,
        height: `${Math.abs(e.clientY - sy)}px`,
      });
    });
    root.addEventListener('mouseup', (e) => {
      if (!dragging) return;
      dragging = false;
      finish({
        x: Math.min(sx, e.clientX),
        y: Math.min(sy, e.clientY),
        w: Math.abs(e.clientX - sx),
        h: Math.abs(e.clientY - sy),
      });
    });
    document.addEventListener('keydown', onKey, true);
  });
}
