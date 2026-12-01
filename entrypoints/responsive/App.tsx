import React from 'react';
import { MSG } from '@/lib/messaging';
import { DEVICE_PRESETS, DEFAULT_DEVICES, type DevicePreset } from './devices';
import { cn, focusRing } from '../sidepanel/components/ui';

interface DeviceInstance {
  uid: number;
  name: string;
  w: number;
  h: number;
  rotated: boolean;
  rk: number; // per-device reload key
}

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

export default function App() {
  const initialUrl = React.useMemo(() => new URLSearchParams(location.search).get('url') || '', []);
  const [url, setUrl] = React.useState(initialUrl);
  const [draft, setDraft] = React.useState(initialUrl);
  const [zoom, setZoom] = React.useState(0.5);
  const [nonce, setNonce] = React.useState(0); // global reload
  const [devices, setDevices] = React.useState<DeviceInstance[]>(() =>
    DEFAULT_DEVICES.map((n) => DEVICE_PRESETS.find((p) => p.name === n)!).map(instanceFrom),
  );
  const [addOpen, setAddOpen] = React.useState(false);
  const [ready, setReady] = React.useState(false);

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
  const removeDevice = (uid: number) => setDevices((d) => d.filter((x) => x.uid !== uid));
  const rotate = (uid: number) => setDevices((d) => d.map((x) => (x.uid === uid ? { ...x, rotated: !x.rotated } : x)));
  const reloadOne = (uid: number) => setDevices((d) => d.map((x) => (x.uid === uid ? { ...x, rk: x.rk + 1 } : x)));

  return (
    <div className="flex min-h-screen flex-col bg-[var(--brand-canvas)] text-fg">
      <header className="sticky top-0 z-20 border-b border-hairline bg-card">
        <div className="flex items-center gap-2 px-3 py-2">
          <div className="flex items-center gap-1.5 pr-1">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="text-ink">
              <rect x="2" y="4" width="20" height="14" rx="2" />
              <path d="M2 20h20" />
            </svg>
            <span className="text-[13px] font-semibold tracking-tight">Responsive</span>
          </div>

          <form
            className="flex min-w-0 flex-1 items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              go();
            }}
          >
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="https://example.com"
              spellCheck={false}
              className={cn(
                'min-w-0 flex-1 rounded-lg border border-hairline bg-[var(--brand-canvas)] px-3 py-1.5 font-mono text-[12px] text-fg placeholder:text-muted-soft',
                focusRing,
              )}
            />
            <button type="submit" className={cn('rounded-lg bg-ink px-3 py-1.5 text-[12px] font-semibold text-on-ink', focusRing)}>
              Go
            </button>
          </form>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-muted">
              <span className="tnum w-8 text-right">{Math.round(zoom * 100)}%</span>
              <input
                type="range"
                min={25}
                max={100}
                step={5}
                value={zoom * 100}
                onChange={(e) => setZoom(Number(e.target.value) / 100)}
                className="h-1 w-24 cursor-pointer accent-[var(--brand-ink)]"
              />
            </label>

            <ToolbarButton title="Reload all frames" onClick={reloadAll}>
              <path d="M23 4v6h-6M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </ToolbarButton>

            <div className="relative">
              <button
                type="button"
                onClick={() => setAddOpen((o) => !o)}
                className={cn('flex items-center gap-1 rounded-lg border border-hairline bg-card px-2.5 py-1.5 text-[12px] font-semibold text-fg hover:bg-hover', focusRing)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Device
              </button>
              {addOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setAddOpen(false)} />
                  <div className="absolute right-0 top-full z-40 mt-1 w-52 overflow-hidden rounded-xl border border-hairline bg-card shadow-lg">
                    {DEVICE_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => addDevice(p)}
                        className={cn('flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] hover:bg-hover', focusRing)}
                      >
                        <span className="font-medium text-fg">{p.name}</span>
                        <span className="tnum text-[11px] text-muted-soft">
                          {p.w}×{p.h}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {!url ? (
        <div className="flex flex-1 items-center justify-center p-8 text-center text-muted">
          <div>
            <p className="text-[14px] font-semibold text-fg">No URL loaded</p>
            <p className="mt-1 text-[12px]">Type an address above and press Go.</p>
          </div>
        </div>
      ) : !ready ? (
        <div className="flex flex-1 items-center justify-center p-8 text-[12px] text-muted">Preparing…</div>
      ) : (
        <div className="flex flex-1 items-start gap-5 overflow-x-auto p-5">
          {devices.map((d) => (
            <DeviceFrame
              key={d.uid}
              device={d}
              url={url}
              zoom={zoom}
              nonce={nonce}
              onRotate={() => rotate(d.uid)}
              onReload={() => reloadOne(d.uid)}
              onRemove={() => removeDevice(d.uid)}
            />
          ))}
          {devices.length === 0 && (
            <div className="mx-auto mt-16 text-center text-[12px] text-muted">Add a device to start previewing.</div>
          )}
        </div>
      )}
    </div>
  );
}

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
  return (
    <div className="shrink-0">
      <div className="mb-1.5 flex items-center justify-between gap-2" style={{ width: w * zoom }}>
        <div className="min-w-0">
          <div className="truncate text-[12px] font-semibold text-fg">{device.name}</div>
          <div className="tnum text-[10px] text-muted-soft">
            {w} × {h}
          </div>
        </div>
        <div className="flex items-center gap-0.5">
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
          <FrameButton title="Remove" onClick={onRemove}>
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </FrameButton>
        </div>
      </div>
      <div
        className="overflow-hidden rounded-xl border border-hairline bg-white shadow-sm"
        style={{ width: w * zoom, height: h * zoom }}
      >
        <iframe
          key={`${device.uid}-${device.rk}-${nonce}-${device.rotated}`}
          src={url}
          title={device.name}
          style={{
            width: w,
            height: h,
            border: '0',
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
          }}
        />
      </div>
    </div>
  );
}

function ToolbarButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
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

function FrameButton({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn('inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-soft hover:bg-hover hover:text-fg', focusRing)}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </svg>
    </button>
  );
}
