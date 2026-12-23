import React from 'react';
import type { Severity } from '@/lib/types';

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/** Lets any nested component ask the content script to highlight an element. */
export const HighlightContext = React.createContext<(selector?: string) => void>(() => {});
export const useHighlight = () => React.useContext(HighlightContext);

/** Shared focus-visible ring (brand requires focus states on all controls). */
export const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-focus-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--brand-canvas)]';

/**
 * SEO Console brand mark (monoline "S" from two offset brackets). Drawn with
 * `currentColor` so it inverts with the theme — ink on light, near-white on dark.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="currentColor"
      className={className}
      role="img"
      aria-label="SEO Console"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M 11.80 28.07 Q 9.50 24.80 11.82 21.54 L 20.18 9.76 Q 22.50 6.50 26.50 6.50 L 49.09 6.50 Q 53.00 6.50 54.84 9.95 L 55.40 11.00 Q 57.00 14.00 54.68 16.49 L 49.52 22.01 Q 47.20 24.50 43.80 24.50 L 36.80 24.50 Q 35.00 24.50 33.97 25.97 L 28.64 33.58 Q 26.80 36.20 23.60 36.20 L 21.10 36.20 Q 17.50 36.20 15.43 33.25 Z M 32.83 11.32 Q 33.80 9.80 35.60 9.80 L 49.20 9.80 Q 51.00 9.80 51.93 11.34 L 52.47 12.26 Q 53.40 13.80 52.11 15.06 L 47.09 19.94 Q 45.80 21.20 44.00 21.20 L 28.30 21.20 Q 26.50 21.20 27.47 19.68 Z"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M 52.20 35.93 Q 54.50 39.20 52.18 42.46 L 43.82 54.24 Q 41.50 57.50 37.50 57.50 L 14.91 57.50 Q 11.00 57.50 9.16 54.05 L 8.60 53.00 Q 7.00 50.00 9.32 47.51 L 14.48 41.99 Q 16.80 39.50 20.20 39.50 L 27.20 39.50 Q 29.00 39.50 30.03 38.03 L 35.36 30.42 Q 37.20 27.80 40.40 27.80 L 42.90 27.80 Q 46.50 27.80 48.57 30.75 Z M 28.70 44.22 Q 29.80 42.80 31.60 42.80 L 47.20 42.80 Q 49.00 42.80 47.88 44.21 L 41.12 52.79 Q 40.00 54.20 38.20 54.20 L 22.80 54.20 Q 21.00 54.20 22.10 52.78 Z"
      />
    </svg>
  );
}

export const SEVERITY_STYLE: Record<
  Severity,
  { text: string; soft: string; label: string }
> = {
  error: { text: 'text-error', soft: 'bg-error-soft', label: 'Error' },
  warning: { text: 'text-warning', soft: 'bg-warning-soft', label: 'Warning' },
  info: { text: 'text-info', soft: 'bg-info-soft', label: 'Notice' },
  pass: { text: 'text-success', soft: 'bg-success-soft', label: 'Pass' },
};

/** Severity is always an icon + a color, never color alone. */
export function SeverityIcon({ severity, className }: { severity: Severity; className?: string }) {
  const c = cn('shrink-0', SEVERITY_STYLE[severity].text, className);
  switch (severity) {
    case 'error':
      return (
        <svg width="14" height="14" viewBox="0 0 24 24" className={c} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
      );
    case 'warning':
      return (
        <svg width="14" height="14" viewBox="0 0 24 24" className={c} fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      );
    case 'pass':
      return (
        <svg width="14" height="14" viewBox="0 0 24 24" className={c} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      );
    default: // info / notice
      return (
        <svg width="14" height="14" viewBox="0 0 24 24" className={c} fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <line x1="12" y1="11" x2="12" y2="16" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </svg>
      );
  }
}

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'ink' | 'accent' | 'success' | 'warning' | 'error' | 'info';
  className?: string;
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-hover text-body',
    ink: 'bg-ink text-on-ink',
    accent: 'bg-info-soft text-accent',
    success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning',
    error: 'bg-error-soft text-error',
    info: 'bg-info-soft text-info',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function IconButton({
  title,
  onClick,
  active,
  children,
}: {
  title: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors',
        active ? 'bg-selected text-accent' : 'text-muted hover:bg-hover hover:text-fg',
        focusRing,
      )}
    >
      {children}
    </button>
  );
}

export function LocateButton({ selector }: { selector?: string }) {
  const highlight = useHighlight();
  if (!selector) return null;
  return (
    <button
      type="button"
      title="Scroll to and highlight on the page"
      aria-label="Highlight on page"
      onClick={() => highlight(selector)}
      className={cn('shrink-0 rounded-md p-1 text-muted-soft hover:bg-hover hover:text-accent', focusRing)}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="7" />
        <line x1="12" y1="1" x2="12" y2="4" />
        <line x1="12" y1="20" x2="12" y2="23" />
        <line x1="1" y1="12" x2="4" y2="12" />
        <line x1="20" y1="12" x2="23" y2="12" />
      </svg>
    </button>
  );
}

export function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="rounded-lg border border-hairline bg-card px-2 py-2">
      <div className="truncate text-[9.5px] font-medium uppercase tracking-normal text-muted">{label}</div>
      <div className={cn('tnum mt-0.5 text-[13px] font-semibold', tone || 'text-fg')}>{value}</div>
    </div>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">{children}</h3>
      {right}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-hairline px-3 py-6 text-center text-muted">
      {children}
    </div>
  );
}

export function CopyButton({ value, title = 'Copy' }: { value: string; title?: string }) {
  const [done, setDone] = React.useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1200);
    } catch {
      /* clipboard unavailable */
    }
  };
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={copy}
      className={cn('shrink-0 rounded-md p-1 text-muted-soft hover:bg-hover hover:text-fg', focusRing, done && 'text-success')}
    >
      {done ? (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      ) : (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="9" y="9" width="13" height="13" rx="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      )}
    </button>
  );
}

export type Tone = 'good' | 'warn' | 'bad' | 'none';

const PILL: Record<Tone, string> = {
  good: 'bg-fill-good text-white',
  warn: 'bg-fill-warn text-white',
  bad: 'bg-fill-bad text-white',
  none: 'bg-hover text-muted',
};

/** Solid verdict: status codes, index/follow, speed. Everything else uses <Say>. */
export function Pill({ tone, wide, title, children }: { tone: Tone; wide?: boolean; title?: string; children: React.ReactNode }) {
  return (
    <span
      title={title}
      className={cn(
        'tnum inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md font-semibold',
        wide ? 'h-7 w-full text-[12.5px]' : 'h-5 px-1.5 text-[11px]',
        PILL[tone],
      )}
    >
      {children}
    </span>
  );
}

const SAY: Record<Tone, string> = { good: 'text-success', warn: 'text-warning', bad: 'text-error', none: 'text-body' };

/** A verdict in coloured text, for everything that should not shout. */
export function Say({ tone, className, children }: { tone: Tone; className?: string; children: React.ReactNode }) {
  return <span className={cn('tnum text-[12px] font-medium', SAY[tone], className)}>{children}</span>;
}

export function statusTone(status: number | null): Tone {
  if (status == null) return 'none';
  return status >= 400 ? 'bad' : status >= 300 ? 'warn' : 'good';
}

export function StatusPill({ status }: { status: number | null }) {
  return <Pill tone={statusTone(status)}>{status ?? '—'}</Pill>;
}

export function Chevron({ open, className }: { open?: boolean; className?: string }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('shrink-0 transition-transform duration-200', open && 'rotate-180', className ?? 'text-muted-soft')}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" className="animate-spin">
      <path d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  );
}

/** A card, and the bordered list used inside opened sections. */
export const cardClass = 'rounded-xl border border-hairline bg-card shadow-[var(--brand-elevation-rest)]';
export const listClass = 'divide-y divide-hairline-soft rounded-lg border border-hairline bg-card';

export function TextButton({ onClick, children, className }: { onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('rounded text-[12px] font-medium text-accent hover:underline', focusRing, className)}
    >
      {children}
    </button>
  );
}

/** First few rows, then a button for the rest. Give it a new `key` to start over. */
export function MoreList<T>({
  items,
  first,
  step = 100,
  render,
}: {
  items: T[];
  first: number;
  step?: number;
  render: (item: T, i: number) => React.ReactNode;
}) {
  const [n, setN] = React.useState(first);
  // Do not hide just one or two rows behind a button.
  const shown = items.length <= n + 2 ? items.length : n;
  const next = Math.min(step, items.length - shown);
  return (
    <div className={listClass}>
      {items.slice(0, shown).map(render)}
      {next > 0 && (
        <TextButton onClick={() => setN(shown + step)} className="w-full px-2.5 py-2 text-left">
          Show {next} more
        </TextButton>
      )}
    </div>
  );
}
