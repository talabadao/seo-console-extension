import React from 'react';
import { parseColor, rgbToHex, formatRgb, formatOklch, rgbToOklch, tonalScale, isLight, type Swatch } from '@/lib/color';
import { cn, CopyButton, focusRing, SectionTitle } from './ui';

// The native EyeDropper API is not in the DOM lib typings yet.
interface EyeDropperResult {
  sRGBHex: string;
}
interface EyeDropperCtor {
  new (): { open(): Promise<EyeDropperResult> };
}
function getEyeDropper(): EyeDropperCtor | null {
  return (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper ?? null;
}

interface Pick {
  hex: string;
  rgb: string;
  oklch: string;
  scale: Swatch[];
  light: boolean;
}

function buildPick(hex: string): Pick | null {
  const rgb = parseColor(hex);
  if (!rgb) return null;
  return {
    hex: rgbToHex(rgb),
    rgb: formatRgb(rgb),
    oklch: formatOklch(rgbToOklch(rgb)),
    scale: tonalScale(rgb),
    light: isLight(rgb),
  };
}

export function ColorPicker() {
  const supported = getEyeDropper() != null;
  const [picks, setPicks] = React.useState<Pick[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const pick = async () => {
    const Ctor = getEyeDropper();
    if (!Ctor) {
      setError('This browser has no EyeDropper API. Chrome/Edge 95+ required.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { sRGBHex } = await new Ctor().open();
      const p = buildPick(sRGBHex);
      if (p) setPicks((prev) => [p, ...prev.filter((x) => x.hex !== p.hex)].slice(0, 8));
    } catch {
      /* user cancelled (Esc) — no error */
    } finally {
      setBusy(false);
    }
  };

  const remove = (hex: string) => setPicks((prev) => prev.filter((p) => p.hex !== hex));

  return (
    <section className="space-y-2">
      <SectionTitle
        right={
          picks.length ? (
            <button
              type="button"
              onClick={() => setPicks([])}
              className={cn('rounded-md px-1.5 py-0.5 text-[11px] text-muted-soft hover:bg-hover hover:text-fg', focusRing)}
            >
              Clear
            </button>
          ) : undefined
        }
      >
        Colour eyedropper
      </SectionTitle>

      <button
        type="button"
        onClick={pick}
        disabled={busy || !supported}
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-xl border border-hairline bg-card px-3 py-2.5 text-[13px] font-semibold text-fg transition-colors hover:bg-hover disabled:opacity-50',
          focusRing,
        )}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m2 22 1-1h3l9-9" />
          <path d="M3 21v-3l9-9" />
          <path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z" />
        </svg>
        {busy ? 'Pick a pixel…' : 'Pick a colour'}
      </button>

      {error && <p className="px-1 text-[11.5px] leading-snug text-error">{error}</p>}
      {supported && picks.length === 0 && !error && (
        <p className="px-1 text-[11px] leading-snug text-muted-soft">
          Click, then hover anywhere on screen — images and iframes included — and click to sample the pixel.
        </p>
      )}

      <div className="space-y-2">
        {picks.map((p) => (
          <ColorCard key={p.hex} pick={p} onRemove={() => remove(p.hex)} />
        ))}
      </div>
    </section>
  );
}

function ColorCard({ pick, onRemove }: { pick: Pick; onRemove: () => void }) {
  return (
    <div className="overflow-hidden rounded-xl border border-hairline bg-card">
      <div className="flex items-center gap-2.5 p-2.5" style={{ background: pick.hex }}>
        <span className="h-8 w-8 shrink-0 rounded-lg border border-black/10 shadow-inner" style={{ background: pick.hex }} />
        <span className={cn('tnum text-[15px] font-bold tracking-tight', pick.light ? 'text-black/80' : 'text-white')}>
          {pick.hex.toUpperCase()}
        </span>
        <div className="flex-1" />
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove"
          className={cn('rounded-md p-1', pick.light ? 'text-black/50 hover:bg-black/10' : 'text-white/70 hover:bg-white/15', focusRing)}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      <div className="space-y-1 px-2.5 py-2">
        <CodeRow label="HEX" value={pick.hex.toUpperCase()} />
        <CodeRow label="RGB" value={pick.rgb} />
        <CodeRow label="OKLCH" value={pick.oklch} />
      </div>

      <div className="px-2.5 pb-2.5">
        <div className="flex overflow-hidden rounded-md">
          {pick.scale.map((s) => (
            <span key={s.step} className="group relative h-6 flex-1" style={{ background: s.hex }} title={`${s.step} · ${s.hex}`} />
          ))}
        </div>
        <div className="mt-1 flex">
          {pick.scale.map((s) => (
            <span key={s.step} className="flex-1 text-center text-[8px] font-medium text-muted-soft">
              {s.step}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function CodeRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-body">{value}</code>
      <CopyButton value={value} />
    </div>
  );
}
