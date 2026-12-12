import React from 'react';
import { MSG } from '@/lib/messaging';
import {
  DEVICE_PRESETS,
  DEFAULT_DEVICES,
  DEVICE_GROUPS,
  KIND_LABEL,
  KIND_ORDER,
  presetsByName,
  type DevicePreset,
} from './devices';
import { cn, focusRing } from '../sidepanel/components/ui';

interface DeviceInstance {
  uid: number;
  name: string;
  w: number;
  h: number;
  rotated: boolean;
  rk: number; // per-device reload key
}

type ZoomMode = 'fit' | number;

const ZOOM_PRESETS: { label: string; value: ZoomMode }[] = [
  { label: 'Fit', value: 'fit' },
  { label: '50%', value: 0.5 },
  { label: '75%', value: 0.75 },
  { label: '100%', value: 1 },
];

const GAP = 20; // matches the gap-5 between frames
const PAD = 20; // matches the p-5 around the scroll area
const MIN_FIT_ZOOM = 0.12;
const LS_KEY = 'seo-console.responsive.v1';

let seq = 1;
function instanceFrom(p: DevicePreset): DeviceInstance {
  return { uid: seq++, name: p.name, w: p.w, h: p.h, rotated: false, rk: 0 };
}

function normalizeUrl(input: string): string {
  const s = input.trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

function hostOf(u: string): string {
  try {
    return new URL(u).host;
  } catch {
    return '';
  }
}

// ── Persistence (best effort) ───────────────────────────────────────────────
type SavedDevice = { name: string; w: number; h: number; rotated: boolean };
type Prefs = { zoom: ZoomMode; devices: SavedDevice[] };

function loadPrefs(): Partial<Prefs> | null {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    const obj = data as Record<string, unknown>;
    const out: Partial<Prefs> = {};
    const z = obj.zoom;
    if (z === 'fit' || z === 0.5 || z === 0.75 || z === 1) out.zoom = z;
    if (Array.isArray(obj.devices)) {
      const devs: SavedDevice[] = [];
      for (const item of obj.devices) {
        if (item && typeof item === 'object') {
          const r = item as Record<string, unknown>;
          if (typeof r.name === 'string' && typeof r.w === 'number' && typeof r.h === 'number') {
            devs.push({ name: r.name, w: r.w, h: r.h, rotated: r.rotated === true });
          }
        }
      }
      out.devices = devs;
    }
    return out;
  } catch {
    return null;
  }
}

export default function App() {
  const initialUrl = React.useMemo(() => new URLSearchParams(location.search).get('url') || '', []);
  const prefs0 = React.useMemo(loadPrefs, []);

  const [url, setUrl] = React.useState(initialUrl);
  const [draft, setDraft] = React.useState(initialUrl);
  const [zoom, setZoom] = React.useState<ZoomMode>(prefs0?.zoom ?? 'fit');
  const [nonce, setNonce] = React.useState(0); // global reload
  const [devices, setDevices] = React.useState<DeviceInstance[]>(() => {
    const saved = prefs0?.devices;
    const seeds: SavedDevice[] =
      saved && saved.length > 0
        ? saved
        : presetsByName(DEFAULT_DEVICES).map((p) => ({ name: p.name, w: p.w, h: p.h, rotated: false }));
    return seeds.map((s) => ({ uid: seq++, name: s.name, w: s.w, h: s.h, rotated: s.rotated, rk: 0 }));
  });
  const [addOpen, setAddOpen] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [containerW, setContainerW] = React.useState(0);

  const urlInputRef = React.useRef<HTMLInputElement | null>(null);
  const roRef = React.useRef<ResizeObserver | null>(null);

  // Ask the background worker to strip frame-blocking headers while we're open.
  // Only render the iframes once the rule is confirmed active, so the first load
  // isn't blocked by X-Frame-Options / CSP.
  React.useEffect(() => {
    let alive = true;
    chrome.runtime
      .sendMessage({ type: MSG.FRAME_BYPASS, on: true })
      .catch(() => {})
      .finally(() => {
        if (alive) setReady(true);
      });
    const off = () => {
      chrome.runtime.sendMessage({ type: MSG.FRAME_BYPASS, on: false }).catch(() => {});
    };
    window.addEventListener('pagehide', off);
    return () => {
      alive = false;
      off();
      window.removeEventListener('pagehide', off);
    };
  }, []);

  // Persist zoom + device set (best effort).
  React.useEffect(() => {
    try {
      const payload: Prefs = {
        zoom,
        devices: devices.map((d) => ({ name: d.name, w: d.w, h: d.h, rotated: d.rotated })),
      };
      localStorage.setItem(LS_KEY, JSON.stringify(payload));
    } catch {
      /* storage unavailable */
    }
  }, [zoom, devices]);

  // Keyboard: "/" focuses the URL bar (unless already typing in a field).
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing =
        !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        urlInputRef.current?.focus();
        urlInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  React.useEffect(() => () => roRef.current?.disconnect(), []);

  const measure = React.useCallback((el: HTMLDivElement | null) => {
    roRef.current?.disconnect();
    if (!el) return;
    setContainerW(Math.max(0, el.clientWidth - PAD * 2));
    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (e) setContainerW(e.contentRect.width);
    });
    ro.observe(el);
    roRef.current = ro;
  }, []);

  // "Fit" scales every visible frame so they sit side by side within the viewport.
  const fitZoom = React.useMemo(() => {
    if (containerW <= 0 || devices.length === 0) return 0.5;
    const totalNatural = devices.reduce((s, d) => s + (d.rotated ? d.h : d.w), 0);
    const gaps = GAP * Math.max(0, devices.length - 1);
    const z = (containerW - gaps - 4) / totalNatural;
    return Math.min(1, Math.max(MIN_FIT_ZOOM, z));
  }, [containerW, devices]);

  const effectiveZoom = zoom === 'fit' ? fitZoom : zoom;

  const activeGroup = React.useMemo(() => {
    const cur = devices
      .map((d) => d.name)
      .sort()
      .join('|');
    const match = DEVICE_GROUPS.find((g) => [...g.devices].sort().join('|') === cur);
    return match?.label ?? null;
  }, [devices]);

  const go = () => {
    const next = normalizeUrl(draft);
    setDraft(next);
    setUrl(next);
    setNonce((n) => n + 1);
  };
  const reloadAll = () => setNonce((n) => n + 1);
  const addDevice = (p: DevicePreset) => {
    setDevices((d) => [...d, instanceFrom(p)]);
    setAddOpen(false);
  };
  const applyGroup = (names: string[]) => setDevices(presetsByName(names).map(instanceFrom));
  const removeDevice = (uid: number) => setDevices((d) => d.filter((x) => x.uid !== uid));
  const rotate = (uid: number) =>
    setDevices((d) => d.map((x) => (x.uid === uid ? { ...x, rotated: !x.rotated } : x)));
  const reloadOne = (uid: number) =>
    setDevices((d) => d.map((x) => (x.uid === uid ? { ...x, rk: x.rk + 1 } : x)));

  const host = hostOf(url);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--brand-canvas)] text-fg">
      <header className="sticky top-0 z-20 border-b border-hairline bg-card">
        {/* Row 1 — brand · URL · zoom · actions */}
        <div className="flex items-center gap-2 px-3 py-2">
          <div className="flex shrink-0 items-center gap-1.5 pr-1">
            <img src="/icon/48.png" alt="" width={20} height={20} className="rounded-[5px]" />
            <span className="hidden text-[13px] font-semibold tracking-tight text-fg sm:inline">SEO Console</span>
          </div>

          <form
            className="flex min-w-0 flex-1 items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              go();
            }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-hairline bg-[var(--brand-canvas)] px-2.5 focus-within:outline-none focus-within:ring-2 focus-within:ring-[var(--brand-focus-ring)] focus-within:ring-offset-1 focus-within:ring-offset-[var(--brand-canvas)]">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted-soft">
                <circle cx="12" cy="12" r="9" />
                <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
              </svg>
              <input
                ref={urlInputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="example.com  (press / to focus)"
                spellCheck={false}
                aria-label="URL to preview"
                className="min-w-0 flex-1 bg-transparent py-1.5 font-mono text-[12px] text-fg outline-none placeholder:text-muted-soft"
              />
            </div>
            <button type="submit" className={cn('shrink-0 rounded-lg bg-ink px-3 py-1.5 text-[12px] font-semibold text-on-ink hover:bg-ink-pressed', focusRing)}>
              Go
            </button>
          </form>

          <div className="flex shrink-0 items-center gap-2">
            <ZoomControl mode={zoom} effective={effectiveZoom} onMode={setZoom} />

            <ToolbarButton title="Reload all frames" onClick={reloadAll}>
              <path d="M23 4v6h-6M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </ToolbarButton>

            <div className="relative">
              <button
                type="button"
                onClick={() => setAddOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={addOpen}
                className={cn('flex items-center gap-1 rounded-lg border border-hairline bg-card px-2.5 py-1.5 text-[12px] font-semibold text-fg hover:bg-hover', focusRing)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span className="hidden sm:inline">Device</span>
              </button>
              {addOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setAddOpen(false)} />
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-40 mt-1 max-h-[70vh] w-56 overflow-y-auto rounded-xl border border-hairline bg-card py-1 shadow-lg"
                  >
                    {KIND_ORDER.map((kind) => {
                      const items = DEVICE_PRESETS.filter((p) => p.kind === kind);
                      if (items.length === 0) return null;
                      return (
                        <div key={kind} className="py-0.5">
                          <div className="px-3 pb-0.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-muted-soft">
                            {KIND_LABEL[kind]}
                          </div>
                          {items.map((p) => (
                            <button
                              key={p.name}
                              type="button"
                              role="menuitem"
                              onClick={() => addDevice(p)}
                              className={cn('flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] hover:bg-hover', focusRing)}
                            >
                              <span className="font-medium text-fg">{p.name}</span>
                              <span className="tnum text-[11px] text-muted-soft">
                                {p.w}×{p.h}
                              </span>
                            </button>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Row 2 — origin · quick device groups · count */}
        <div className="flex items-center gap-2 border-t border-hairline-soft px-3 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-muted-soft">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" />
            </svg>
            <span className="truncate font-mono">{host || 'No site loaded'}</span>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            <span className="hidden text-[11px] text-muted-soft sm:inline">Presets</span>
            <div className="flex items-center gap-0.5">
              {DEVICE_GROUPS.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  onClick={() => applyGroup(g.devices)}
                  className={cn(
                    'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                    activeGroup === g.label
                      ? 'bg-selected text-accent'
                      : 'text-muted hover:bg-hover hover:text-fg',
                    focusRing,
                  )}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <span className="tnum ml-1 rounded-full bg-hover px-2 py-0.5 text-[10.5px] font-medium text-muted">
              {devices.length} {devices.length === 1 ? 'device' : 'devices'}
            </span>
          </div>
        </div>
      </header>

      {!url ? (
        <EmptyState
          title="No URL loaded"
          hint="Type an address above and press Go. Press / anywhere to jump to the URL bar."
        />
      ) : !ready ? (
        <div className="flex flex-1 items-center justify-center gap-2 p-8 text-[12px] text-muted">
          <Spinner size={14} />
          Preparing frames…
        </div>
      ) : devices.length === 0 ? (
        <EmptyState title="No devices" hint="Add a device or pick a preset above to start previewing." />
      ) : (
        <div ref={measure} className="flex flex-1 items-start gap-5 overflow-x-auto p-5">
          {devices.map((d) => (
            <DeviceFrame
              key={d.uid}
              device={d}
              url={url}
              zoom={effectiveZoom}
              nonce={nonce}
              onRotate={() => rotate(d.uid)}
              onReload={() => reloadOne(d.uid)}
              onRemove={() => removeDevice(d.uid)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex flex-1 items-center justify-center p-8 text-center">
      <div className="max-w-xs">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-hairline bg-card text-muted-soft">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
            <rect x="2" y="4" width="14" height="10" rx="1.5" />
            <rect x="17" y="8" width="5" height="12" rx="1.5" />
          </svg>
        </div>
        <p className="text-[14px] font-semibold text-fg">{title}</p>
        <p className="mt-1 text-[12px] leading-snug text-muted">{hint}</p>
      </div>
    </div>
  );
}

function ZoomControl({
  mode,
  effective,
  onMode,
}: {
  mode: ZoomMode;
  effective: number;
  onMode: (m: ZoomMode) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex items-center rounded-lg border border-hairline bg-card p-0.5">
        {ZOOM_PRESETS.map((o) => {
          const active = mode === o.value;
          return (
            <button
              key={String(o.value)}
              type="button"
              onClick={() => onMode(o.value)}
              aria-pressed={active}
              className={cn(
                'rounded-md px-2 py-1 text-[11px] font-medium transition-colors',
                active ? 'bg-selected text-accent' : 'text-muted hover:bg-hover hover:text-fg',
                focusRing,
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {mode === 'fit' && (
        <span className="tnum hidden w-9 text-[11px] text-muted-soft md:inline">{Math.round(effective * 100)}%</span>
      )}
    </div>
  );
}

type FrameStatus = 'loading' | 'loaded' | 'slow' | 'blocked';

function DeviceFrame({
  device,
  url,
  zoom,
  nonce,
  onRotate,
  onReload,
  onRemove,
}: {
  device: DeviceInstance;
  url: string;
  zoom: number;
  nonce: number;
  onRotate: () => void;
  onReload: () => void;
  onRemove: () => void;
}) {
  const w = device.rotated ? device.h : device.w;
  const h = device.rotated ? device.w : device.h;
  const orientation = w > h ? 'Landscape' : 'Portrait';
  const vw = Math.round(w * zoom);
  const vh = Math.round(h * zoom);

  const [status, setStatus] = React.useState<FrameStatus>('loading');
  // Reset to loading whenever the frame navigates or is reloaded.
  const loadKey = `${device.rk}|${nonce}|${url}`;
  React.useEffect(() => {
    setStatus('loading');
    const t = window.setTimeout(() => {
      setStatus((s) => (s === 'loading' ? 'slow' : s));
    }, 8000);
    return () => window.clearTimeout(t);
  }, [loadKey]);

  return (
    <div className="flex shrink-0 flex-col overflow-hidden rounded-xl border border-hairline bg-card shadow-sm" style={{ width: vw }}>
      {/* Device "chrome": label bar */}
      <div className="flex items-center justify-between gap-1 border-b border-hairline-soft px-2 py-1.5">
        <div className="min-w-0">
          <div className="truncate text-[11px] font-semibold leading-tight text-fg">{device.name}</div>
          <div className="tnum text-[9.5px] leading-tight text-muted-soft">
            {w} × {h} · {orientation}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <FrameButton title="Rotate" onClick={onRotate}>
            <path d="M21 2v6h-6" />
            <path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
            <path d="M3 22v-6h6" />
            <path d="M21 12a9 9 0 0 1-15 6.7L3 16" />
          </FrameButton>
          <FrameButton title="Reload" onClick={onReload}>
            <path d="M23 4v6h-6M1 20v-6h6" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </FrameButton>
          <FrameButton title="Open in new tab" href={url}>
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
            <path d="M15 3h6v6" />
            <path d="M10 14 21 3" />
          </FrameButton>
          <FrameButton title="Remove" onClick={onRemove}>
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </FrameButton>
        </div>
      </div>

      {/* Screen */}
      <div className="relative bg-white" style={{ width: vw, height: vh }}>
        <iframe
          key={`${device.uid}-${device.rk}-${nonce}`}
          src={url}
          title={`${device.name} — ${url}`}
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('blocked')}
          style={{
            width: w,
            height: h,
            border: '0',
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
          }}
        />

        {status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-card text-muted">
            <Spinner size={18} />
            <span className="text-[11px]">Loading…</span>
          </div>
        )}

        {status === 'slow' && (
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 border-t border-hairline bg-card px-2 py-1.5 text-[10px] text-muted">
            <span className="flex min-w-0 items-center gap-1">
              <Spinner size={11} />
              <span className="truncate">Still loading…</span>
            </span>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn('shrink-0 rounded font-medium text-accent hover:underline', focusRing)}
            >
              Open in new tab
            </a>
          </div>
        )}

        {status === 'blocked' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-card p-3 text-center">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-muted-soft">
              <circle cx="12" cy="12" r="9" />
              <path d="m5.6 5.6 12.8 12.8" />
            </svg>
            <div className="text-[11px] font-semibold text-fg">Can’t display in a frame</div>
            <p className="text-[10px] leading-snug text-muted">This site refused to load here.</p>
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={cn('mt-0.5 inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1 text-[10px] font-semibold text-on-ink hover:bg-ink-pressed', focusRing)}
            >
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <path d="M15 3h6v6" />
                <path d="M10 14 21 3" />
              </svg>
              Open in new tab
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="animate-spin text-muted-soft" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function ToolbarButton({
  title,
  onClick,
  children,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn('inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-card text-muted hover:bg-hover hover:text-fg', focusRing)}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}

function FrameButton({
  title,
  onClick,
  href,
  children,
}: {
  title: string;
  onClick?: () => void;
  href?: string;
  children: React.ReactNode;
}) {
  const cls = cn(
    'inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-soft hover:bg-hover hover:text-fg',
    focusRing,
  );
  const icon = (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" title={title} aria-label={title} className={cls}>
        {icon}
      </a>
    );
  }
  return (
    <button type="button" title={title} aria-label={title} onClick={onClick} className={cls}>
      {icon}
    </button>
  );
}
