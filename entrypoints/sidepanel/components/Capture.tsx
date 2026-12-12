import React from 'react';
import { captureVisibleArea, captureFullPage, captureSelectedArea, name, type CaptureResult } from '../capture';
import { cn, focusRing, SectionTitle } from './ui';
import { CaptureStudio } from './CaptureStudio';

type Kind = 'visible' | 'full' | 'area';

interface Shot {
  result: CaptureResult;
  filename: string;
}

export function CaptureTools() {
  const [busy, setBusy] = React.useState<Kind | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);
  const [shot, setShot] = React.useState<Shot | null>(null);

  const activeTab = async (): Promise<chrome.tabs.Tab | null> => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab ?? null;
  };

  const run = async (kind: Kind) => {
    if (busy) return;
    const tab = await activeTab();
    if (!tab || tab.id == null || !/^https?:/i.test(tab.url || '')) {
      setStatus('Open an http(s) page to capture it.');
      return;
    }
    setBusy(kind);
    setStatus(null);
    try {
      let result: CaptureResult | null = null;
      if (kind === 'visible') {
        result = await captureVisibleArea(tab);
      } else if (kind === 'area') {
        setStatus('Drag to select an area on the page…');
        result = await captureSelectedArea(tab);
        if (!result) setStatus('Selection cancelled.');
      } else {
        result = await new Promise<CaptureResult | null>((resolve) => {
          captureFullPage(tab, (d, t) => setStatus(`Capturing… tile ${d}/${t}`))
            .then((r) => resolve(r))
            .catch((e) => {
              setStatus(e instanceof Error ? e.message : 'Full-page capture failed.');
              resolve(null);
            });
        });
      }
      if (result) {
        setStatus(null);
        setShot({ result, filename: name(tab.url, result.kind) });
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Capture failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="space-y-2">
      <SectionTitle>Capture</SectionTitle>
      <div className="grid grid-cols-3 gap-2">
        <CaptureButton label="Visible" busy={busy === 'visible'} disabled={!!busy} onClick={() => run('visible')}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="12" cy="12" r="3" />
        </CaptureButton>
        <CaptureButton label="Full page" busy={busy === 'full'} disabled={!!busy} onClick={() => run('full')}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </CaptureButton>
        <CaptureButton label="Area" busy={busy === 'area'} disabled={!!busy} onClick={() => run('area')}>
          <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
        </CaptureButton>
      </div>
      {status && <p className="px-1 text-[11.5px] leading-snug text-muted">{status}</p>}
      {shot && (
        <CaptureStudio
          dataUrl={shot.result.dataUrl}
          width={shot.result.width}
          height={shot.result.height}
          filename={shot.filename}
          onClose={() => setShot(null)}
        />
      )}
    </section>
  );
}

function CaptureButton({
  label,
  busy,
  disabled,
  onClick,
  children,
}: {
  label: string;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'flex flex-col items-center gap-1.5 rounded-xl border border-hairline bg-card px-2 py-2.5 text-[11px] font-semibold text-fg transition-colors hover:bg-hover disabled:opacity-50',
        focusRing,
      )}
    >
      {busy ? (
        <svg width="18" height="18" viewBox="0 0 24 24" className="animate-spin text-accent" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M21 12a9 9 0 1 1-6.22-8.56" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          {children}
        </svg>
      )}
      {label}
    </button>
  );
}
