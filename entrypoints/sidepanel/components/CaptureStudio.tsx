import React from 'react';
import { cn, focusRing, IconButton } from './ui';

// A full-window screenshot editor (opened in its own pop-up window). The shot is
// kept on a canvas at its real device-pixel size; the on-screen canvas is CSS-
// scaled to fit. Annotations are stored as shapes and composited onto the image
// for Copy / Download. Pointer coordinates map CSS → canvas pixels via the
// canvas bounding rect, so drawing stays accurate at any zoom.

const FONT = "'Euclid Circular A', ui-sans-serif, system-ui, sans-serif";

type Tool = 'rect' | 'arrow' | 'pen' | 'text' | 'highlight' | 'blur' | 'crop';

interface Pt {
  x: number;
  y: number;
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Shape =
  | { tool: 'rect'; x: number; y: number; w: number; h: number; color: string; width: number }
  | { tool: 'arrow'; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { tool: 'pen'; points: Pt[]; color: string; width: number }
  | { tool: 'highlight'; points: Pt[]; color: string; width: number }
  | { tool: 'text'; x: number; y: number; text: string; color: string; size: number }
  | { tool: 'blur'; x: number; y: number; w: number; h: number };

interface Editing {
  id: number;
  x: number;
  y: number;
  value: string;
}

const SWATCHES = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#a855f7', '#111111', '#ffffff'];
const WIDTHS = [2, 4, 8];
const TOOLS: { id: Tool; label: string; keys: string }[] = [
  { id: 'rect', label: 'Rectangle', keys: 'R' },
  { id: 'arrow', label: 'Arrow', keys: 'A' },
  { id: 'pen', label: 'Pen', keys: 'P' },
  { id: 'highlight', label: 'Highlighter', keys: 'H' },
  { id: 'text', label: 'Text', keys: 'T' },
  { id: 'blur', label: 'Blur', keys: 'B' },
  { id: 'crop', label: 'Crop', keys: 'C' },
];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const textSizeFor = (w: number) => 16 + w * 4; // stroke 2/4/8 → 24/32/48 px

export function CaptureStudio({
  dataUrl,
  width,
  height,
  filename,
  onClose,
}: {
  dataUrl: string;
  width: number;
  height: number;
  filename: string;
  onClose: () => void;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const draggingRef = React.useRef(false);
  const startRef = React.useRef<Pt | null>(null);
  const draftRef = React.useRef<Shape | null>(null);
  const editingRef = React.useRef<Editing | null>(null);

  const [img, setImg] = React.useState<HTMLImageElement | null>(null);
  const [dims, setDims] = React.useState<{ w: number; h: number }>({ w: width, h: height });
  const [shapes, setShapes] = React.useState<Shape[]>([]);
  const [draft, setDraft] = React.useState<Shape | null>(null);
  const [cropRect, setCropRect] = React.useState<Box | null>(null);
  const [editing, setEditing] = React.useState<Editing | null>(null);

  const [tool, setTool] = React.useState<Tool>('rect');
  const [color, setColor] = React.useState<string>('#ef4444');
  const [strokeW, setStrokeW] = React.useState<number>(4);
  const [zoom, setZoom] = React.useState<'fit' | number>('fit');
  const [scale, setScale] = React.useState<number>(1);

  const [copied, setCopied] = React.useState(false);
  const [copyErr, setCopyErr] = React.useState<string | null>(null);

  editingRef.current = editing;

  // Load the captured image.
  React.useEffect(() => {
    let on = true;
    const im = new Image();
    im.onload = () => {
      if (!on) return;
      setImg(im);
      setDims({ w: im.naturalWidth || width, h: im.naturalHeight || height });
    };
    im.src = dataUrl;
    return () => {
      on = false;
    };
  }, [dataUrl, width, height]);

  React.useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  // Compute the on-screen scale. "fit" shrinks the whole shot into the viewport
  // (never upscaling); a number is an explicit zoom where 1 = 100% real pixels.
  React.useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const recompute = () => {
      if (zoom === 'fit') {
        const availW = vp.clientWidth - 48;
        const availH = vp.clientHeight - 48;
        setScale(Math.min(1, availW / dims.w, availH / dims.h) || 1);
      } else {
        setScale(zoom);
      }
    };
    recompute();
    if (zoom !== 'fit') return;
    const ro = new ResizeObserver(recompute);
    ro.observe(vp);
    return () => ro.disconnect();
  }, [zoom, dims.w, dims.h]);

  // Redraw whenever anything visible changes.
  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    paint(ctx, img, dims, shapes, draft, tool === 'crop' ? cropRect : null);
  }, [img, dims, shapes, draft, cropRect, tool]);

  // Focus the text box as soon as one opens.
  React.useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing?.id]);

  const undo = React.useCallback(() => setShapes((s) => s.slice(0, -1)), []);
  const clearAll = React.useCallback(() => {
    setShapes([]);
    setDraft(null);
    setCropRect(null);
    setEditing(null);
  }, []);

  /** Commit the open text box (if any) into a shape. Called before compositing. */
  const flushText = React.useCallback(() => {
    const e = editingRef.current;
    if (!e) return;
    if (e.value.trim()) {
      const shape: Shape = { tool: 'text', x: e.x, y: e.y, text: e.value, color, size: textSizeFor(strokeW) };
      setShapes((s) => [...s, shape]);
    }
    editingRef.current = null;
    setEditing(null);
  }, [color, strokeW]);

  const pickTool = (t: Tool) => {
    flushText();
    setCropRect(null);
    setTool(t);
  };

  // Keyboard shortcuts (ignored while typing in the text box).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editingRef.current) return; // the textarea handles its own keys
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        undo();
        return;
      }
      const hit = TOOLS.find((t) => t.keys.toLowerCase() === e.key.toLowerCase());
      if (hit && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setCropRect(null);
        setTool(hit.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, undo]);

  const toCanvas = (e: React.PointerEvent): Pt => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const r = canvas.getBoundingClientRect();
    const sx = r.width ? canvas.width / r.width : 1;
    const sy = r.height ? canvas.height / r.height : 1;
    return {
      x: clamp((e.clientX - r.left) * sx, 0, canvas.width),
      y: clamp((e.clientY - r.top) * sy, 0, canvas.height),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!img) return;
    const p = toCanvas(e);

    if (tool === 'text') {
      // Commit any open box, then open a fresh one where we clicked. Handling this
      // on pointer-down (not a focus-stealing input autoFocus) avoids the race that
      // made the box vanish on click.
      e.preventDefault();
      flushText();
      setEditing({ id: Date.now(), x: p.x, y: p.y, value: '' });
      return;
    }

    canvasRef.current?.setPointerCapture?.(e.pointerId);
    startRef.current = p;
    draggingRef.current = true;
    if (tool === 'crop') setCropRect({ x: p.x, y: p.y, w: 0, h: 0 });
    else if (tool === 'pen') setDraft({ tool: 'pen', points: [p], color, width: strokeW });
    else if (tool === 'highlight') setDraft({ tool: 'highlight', points: [p], color, width: strokeW });
    else if (tool === 'rect') setDraft({ tool: 'rect', x: p.x, y: p.y, w: 0, h: 0, color, width: strokeW });
    else if (tool === 'blur') setDraft({ tool: 'blur', x: p.x, y: p.y, w: 0, h: 0 });
    else if (tool === 'arrow') setDraft({ tool: 'arrow', x1: p.x, y1: p.y, x2: p.x, y2: p.y, color, width: strokeW });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    const s = startRef.current;
    if (!s) return;
    const p = toCanvas(e);
    if (tool === 'crop') {
      setCropRect({ x: s.x, y: s.y, w: p.x - s.x, h: p.y - s.y });
      return;
    }
    setDraft((d) => {
      if (!d) return d;
      if (d.tool === 'rect' || d.tool === 'blur') return { ...d, w: p.x - s.x, h: p.y - s.y };
      if (d.tool === 'arrow') return { ...d, x2: p.x, y2: p.y };
      if (d.tool === 'pen' || d.tool === 'highlight') return { ...d, points: [...d.points, p] };
      return d;
    });
  };

  const onPointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    startRef.current = null;
    if (tool === 'crop') {
      setCropRect((c) => (c ? normalizeBox(c) : c));
      return;
    }
    const d = draftRef.current;
    if (d) {
      const v = normalizeShape(d);
      if (v) setShapes((s) => [...s, v]);
    }
    setDraft(null);
  };

  const applyCrop = () => {
    if (!cropRect || !img) return;
    flushText();
    const c = normalizeBox(cropRect);
    if (c.w < 4 || c.h < 4) {
      setCropRect(null);
      return;
    }
    const full = document.createElement('canvas');
    full.width = dims.w;
    full.height = dims.h;
    const fctx = full.getContext('2d');
    if (!fctx) return;
    paint(fctx, img, dims, shapes, null, null);

    const outW = Math.round(c.w);
    const outH = Math.round(c.h);
    const out = document.createElement('canvas');
    out.width = outW;
    out.height = outH;
    const octx = out.getContext('2d');
    if (!octx) return;
    octx.drawImage(full, c.x, c.y, c.w, c.h, 0, 0, outW, outH);

    const url = out.toDataURL('image/png');
    const next = new Image();
    next.onload = () => {
      setImg(next);
      setDims({ w: outW, h: outH });
      setShapes([]);
      setCropRect(null);
      setTool('rect');
    };
    next.src = url;
  };

  const compositeCanvas = (): HTMLCanvasElement | null => {
    if (!img) return null;
    const c = document.createElement('canvas');
    c.width = dims.w;
    c.height = dims.h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    paint(ctx, img, dims, shapes, null, null);
    return c;
  };

  const copy = async () => {
    flushText();
    try {
      await new Promise((r) => requestAnimationFrame(r)); // let the flushed text paint
      const canvas = compositeCanvas();
      if (!canvas) throw new Error('no image');
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('encode failed');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopyErr(null);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopyErr('Copy was blocked by the browser. Use Download instead.');
      setTimeout(() => setCopyErr(null), 3200);
    }
  };

  const download = () => {
    flushText();
    requestAnimationFrame(() => {
      const canvas = compositeCanvas();
      if (!canvas) return;
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || 'screenshot.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      }, 'image/png');
    });
  };

  const zoomPct = Math.round(scale * 100);
  const dispW = Math.round(dims.w * scale);
  const dispH = Math.round(dims.h * scale);
  const curSize = textSizeFor(strokeW);

  return (
    <div className="anim-fade fixed inset-0 z-[2147483000] flex flex-col bg-canvas text-fg">
      {/* Header */}
      <header className="flex items-center gap-2 border-b border-hairline bg-card px-3 py-2">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="shrink-0 text-ink" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 19 7-7 3 3-7 7-3-3z" />
          <path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
          <path d="m2 2 7.586 7.586" />
          <circle cx="11" cy="11" r="2" />
        </svg>
        <span className="text-[13px] font-semibold tracking-tight">Edit screenshot</span>
        <span className="tnum rounded-full bg-hover px-1.5 py-0.5 text-[10px] font-medium text-muted">
          {dims.w}×{dims.h}
        </span>
        <div className="flex-1" />
        {/* Zoom segmented control */}
        <div className="flex items-center gap-0.5 rounded-lg bg-hover p-0.5">
          <Seg active={zoom === 'fit'} onClick={() => setZoom('fit')}>Fit</Seg>
          <Seg active={zoom !== 'fit' && zoomPct === 100} onClick={() => setZoom(1)}>100%</Seg>
          <IconButton title="Zoom out" onClick={() => setZoom(clamp((typeof zoom === 'number' ? zoom : scale) / 1.25, 0.1, 5))}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="5" y1="12" x2="19" y2="12" /></svg>
          </IconButton>
          <span className="tnum w-10 text-center text-[11px] text-muted">{zoomPct}%</span>
          <IconButton title="Zoom in" onClick={() => setZoom(clamp((typeof zoom === 'number' ? zoom : scale) * 1.25, 0.1, 5))}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
          </IconButton>
        </div>
        <span className="mx-0.5 h-5 w-px bg-hairline" />
        <IconButton title="Close editor (Esc)" onClick={onClose}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
        </IconButton>
      </header>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-hairline bg-card px-2.5 py-1.5">
        <div className="flex items-center gap-0.5 rounded-lg bg-hover p-0.5">
          {TOOLS.map((t) => (
            <ToolBtn key={t.id} title={`${t.label} (${t.keys})`} active={tool === t.id} onClick={() => pickTool(t.id)}>
              {TOOL_ICON[t.id]}
            </ToolBtn>
          ))}
        </div>

        <span className="mx-0.5 h-5 w-px bg-hairline" />

        <div className="flex items-center gap-1">
          {SWATCHES.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              aria-label={`Colour ${c}`}
              onClick={() => setColor(c)}
              className={cn(
                'h-5 w-5 shrink-0 rounded-full border border-black/15 transition-transform duration-150 hover:scale-110',
                focusRing,
                color === c && 'scale-110 ring-2 ring-offset-1 ring-[var(--brand-focus-ring)] ring-offset-[var(--brand-card)]',
              )}
              style={{ background: c }}
            />
          ))}
        </div>

        <span className="mx-0.5 h-5 w-px bg-hairline" />

        <div className="flex items-center gap-0.5">
          {WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              title={tool === 'text' ? `Text size ${textSizeFor(w)}px` : `Stroke ${w}px`}
              aria-label={`Size ${w}`}
              onClick={() => setStrokeW(w)}
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors duration-150',
                strokeW === w ? 'bg-selected text-accent' : 'text-muted hover:bg-hover hover:text-fg',
                focusRing,
              )}
            >
              {tool === 'text' ? (
                <span className="font-semibold leading-none" style={{ fontSize: 9 + w }}>A</span>
              ) : (
                <span className="rounded-full bg-current" style={{ width: w + 2, height: w + 2 }} />
              )}
            </button>
          ))}
        </div>

        <div className="flex-1" />

        <IconButton title="Undo (Ctrl+Z)" onClick={undo}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7v6h6" /><path d="M3 13a9 9 0 1 0 3-7.7L3 8" /></svg>
        </IconButton>
        <IconButton title="Clear all" onClick={clearAll}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /></svg>
        </IconButton>
      </div>

      {/* Crop action bar. Shown as soon as the tool is picked: appearing mid-drag would
          shrink the canvas under the pointer and shift the selection. */}
      {tool === 'crop' && (
        <div className="anim-slide-down flex items-center gap-2 border-b border-hairline bg-selected/60 px-3 py-1.5 text-[11.5px]">
          <span className="text-muted">Drag to frame, then apply the crop.</span>
          <div className="flex-1" />
          <button type="button" onClick={() => pickTool('rect')} className={cn('rounded-md px-2 py-1 text-[11.5px] font-medium text-muted transition-colors hover:bg-hover hover:text-fg', focusRing)}>
            Cancel
          </button>
          <button type="button" onClick={applyCrop} disabled={!cropRect} className={cn('rounded-md bg-ink px-2.5 py-1 text-[11.5px] font-semibold text-on-ink transition-colors hover:bg-ink-pressed disabled:opacity-50', focusRing)}>
            Apply crop
          </button>
        </div>
      )}

      {/* Canvas viewport */}
      <div ref={viewportRef} className="cs-checker relative flex-1 overflow-auto">
        <div className="flex min-h-full w-full items-start justify-center p-6">
          {img ? (
            <div className="relative anim-pop shrink-0" style={{ width: dispW, height: dispH }}>
              <canvas
                ref={canvasRef}
                width={dims.w}
                height={dims.h}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                className="block rounded-lg border border-hairline shadow-lg"
                style={{
                  width: '100%',
                  height: '100%',
                  touchAction: 'none',
                  cursor: tool === 'text' ? 'text' : 'crosshair',
                }}
              />
              {editing && (
                <textarea
                  ref={inputRef}
                  value={editing.value}
                  onChange={(e) => setEditing((d) => (d ? { ...d, value: e.target.value } : d))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      flushText();
                    } else if (e.key === 'Escape') {
                      e.stopPropagation();
                      editingRef.current = null;
                      setEditing(null);
                    } else {
                      e.stopPropagation();
                    }
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  rows={1}
                  placeholder="Type…  ↵ to place"
                  className={cn('absolute z-10 resize-none overflow-hidden rounded-md border border-accent bg-card/95 px-1.5 py-0.5 leading-tight text-fg shadow outline-none', focusRing)}
                  style={{
                    left: editing.x * scale,
                    top: editing.y * scale,
                    minWidth: 120,
                    color,
                    fontSize: Math.max(12, curSize * scale),
                    fontFamily: FONT,
                    fontWeight: 600,
                  }}
                />
              )}
            </div>
          ) : (
            <div className="flex h-40 items-center justify-center text-[12px] text-muted">Loading capture…</div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="border-t border-hairline bg-card px-3 py-2.5">
        {copyErr && <p className="anim-slide-up mb-1.5 text-[11.5px] leading-snug text-error">{copyErr}</p>}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={copy}
            disabled={!img}
            className={cn(
              'relative flex flex-1 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-ink px-3 py-2 text-[12.5px] font-semibold text-on-ink transition-all duration-150 hover:bg-ink-pressed disabled:opacity-50',
              focusRing,
            )}
          >
            {copied ? (
              <span className="anim-toast flex items-center gap-1.5">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                Copied to clipboard
              </span>
            ) : (
              <>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                Copy
              </>
            )}
          </button>
          <button
            type="button"
            onClick={download}
            disabled={!img}
            className={cn('flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-hairline bg-card px-3 py-2 text-[12.5px] font-semibold text-fg transition-all duration-150 hover:bg-hover disabled:opacity-50', focusRing)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></svg>
            Download
          </button>
          <button type="button" onClick={onClose} className={cn('rounded-lg px-3 py-2 text-[12.5px] font-medium text-muted transition-colors hover:bg-hover hover:text-fg', focusRing)}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-md px-2 py-1 text-[11px] font-semibold transition-colors duration-150',
        active ? 'bg-card text-fg shadow-sm' : 'text-muted hover:text-fg',
        focusRing,
      )}
    >
      {children}
    </button>
  );
}

function ToolBtn({ title, active, onClick, children }: { title: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title.replace(/\s*\(.*\)$/, '')}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-all duration-150',
        active ? 'bg-card text-accent shadow-sm' : 'text-muted hover:bg-card/60 hover:text-fg',
        focusRing,
      )}
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}

const TOOL_ICON: Record<Tool, React.ReactNode> = {
  rect: <rect x="4" y="6" width="16" height="12" rx="1.5" />,
  arrow: (
    <>
      <line x1="5" y1="19" x2="19" y2="5" />
      <path d="M11 5h8v8" />
    </>
  ),
  pen: (
    <>
      <path d="M12 19l7-7 3 3-7 7-3-3z" />
      <path d="M18 13 15 3l-2 2 5 8z" />
    </>
  ),
  highlight: (
    <>
      <path d="M9 11l-4 4v4h4l4-4" />
      <path d="M13 7l4 4 4-4-4-4-4 4z" />
    </>
  ),
  text: <path d="M4 6h16M12 6v13M9 19h6" />,
  blur: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" />
    </>
  ),
  crop: (
    <>
      <path d="M6 2v14a2 2 0 0 0 2 2h14" />
      <path d="M2 6h14a2 2 0 0 1 2 2v14" />
    </>
  ),
};

// ── drawing ────────────────────────────────────────────────────────────────

function normalizeBox(b: Box): Box {
  return { x: Math.min(b.x, b.x + b.w), y: Math.min(b.y, b.y + b.h), w: Math.abs(b.w), h: Math.abs(b.h) };
}

function normalizeShape(d: Shape): Shape | null {
  switch (d.tool) {
    case 'rect':
    case 'blur': {
      const b = normalizeBox({ x: d.x, y: d.y, w: d.w, h: d.h });
      if (b.w < 3 || b.h < 3) return null;
      return { ...d, x: b.x, y: b.y, w: b.w, h: b.h };
    }
    case 'arrow':
      return Math.hypot(d.x2 - d.x1, d.y2 - d.y1) < 4 ? null : d;
    case 'pen':
    case 'highlight':
      return d.points.length < 2 ? null : d;
    case 'text':
      return d.text.trim() ? d : null;
    default:
      return null;
  }
}

function paint(ctx: CanvasRenderingContext2D, image: HTMLImageElement, dims: { w: number; h: number }, shapes: Shape[], draft: Shape | null, crop: Box | null) {
  ctx.clearRect(0, 0, dims.w, dims.h);
  ctx.drawImage(image, 0, 0, dims.w, dims.h);
  for (const s of shapes) drawShape(ctx, image, s);
  if (draft) drawShape(ctx, image, draft);
  if (crop) drawCropOverlay(ctx, dims, crop);
}

function drawShape(ctx: CanvasRenderingContext2D, image: HTMLImageElement, s: Shape) {
  switch (s.tool) {
    case 'rect': {
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineJoin = 'round';
      ctx.strokeRect(s.x, s.y, s.w, s.h);
      ctx.restore();
      break;
    }
    case 'arrow':
      drawArrow(ctx, s.x1, s.y1, s.x2, s.y2, s.color, s.width);
      break;
    case 'pen':
      strokePath(ctx, s.points, s.color, s.width, 1);
      break;
    case 'highlight':
      strokePath(ctx, s.points, s.color, s.width * 4, 0.35);
      break;
    case 'text': {
      ctx.save();
      ctx.fillStyle = s.color;
      ctx.textBaseline = 'top';
      ctx.font = `600 ${s.size}px ${FONT}`;
      for (const [i, line] of s.text.split('\n').entries()) ctx.fillText(line, s.x, s.y + i * s.size * 1.25);
      ctx.restore();
      break;
    }
    case 'blur':
      pixelate(ctx, image, s.x, s.y, s.w, s.h);
      break;
    default:
      break;
  }
}

function strokePath(ctx: CanvasRenderingContext2D, pts: Pt[], color: string, lineWidth: number, alpha: number) {
  const first = pts[0];
  if (!first) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  if (pts.length === 1) ctx.lineTo(first.x + 0.01, first.y + 0.01);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (!p) continue;
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawArrow(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, w: number) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.max(10, w * 3.5);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - len * Math.cos(ang - Math.PI / 7), y2 - len * Math.sin(ang - Math.PI / 7));
  ctx.lineTo(x2 - len * Math.cos(ang + Math.PI / 7), y2 - len * Math.sin(ang + Math.PI / 7));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function pixelate(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const b = normalizeBox({ x, y, w, h });
  if (b.w < 2 || b.h < 2) return;
  const block = Math.max(6, Math.round(Math.min(b.w, b.h) / 10));
  const sw = Math.max(1, Math.round(b.w / block));
  const sh = Math.max(1, Math.round(b.h / block));
  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext('2d');
  if (!tctx) return;
  tctx.drawImage(image, b.x, b.y, b.w, b.h, 0, 0, sw, sh);
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, sw, sh, b.x, b.y, b.w, b.h);
  ctx.imageSmoothingEnabled = prev;
}

function drawCropOverlay(ctx: CanvasRenderingContext2D, dims: { w: number; h: number }, box: Box) {
  const c = normalizeBox(box);
  ctx.save();
  ctx.fillStyle = 'rgba(15,23,42,0.45)';
  ctx.fillRect(0, 0, dims.w, c.y);
  ctx.fillRect(0, c.y + c.h, dims.w, dims.h - (c.y + c.h));
  ctx.fillRect(0, c.y, c.x, c.h);
  ctx.fillRect(c.x + c.w, c.y, dims.w - (c.x + c.w), c.h);
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(c.x, c.y, c.w, c.h);
  ctx.setLineDash([]);
  ctx.restore();
}
