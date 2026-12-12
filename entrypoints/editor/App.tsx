import React from 'react';
import { CaptureStudio } from '../sidepanel/components/CaptureStudio';
import { takeCapture, type StoredCapture } from '../sidepanel/capture-store';

// The pop-out screenshot editor. The side panel captures the shot, stashes it in
// IndexedDB, and opens this page in a dedicated pop-up window (?id=…) so there is
// room to see and annotate — the panel is far too narrow for it.

type State =
  | { phase: 'loading' }
  | { phase: 'ready'; capture: StoredCapture }
  | { phase: 'empty' };

export default function App() {
  const [state, setState] = React.useState<State>({ phase: 'loading' });

  React.useEffect(() => {
    const id = new URLSearchParams(location.search).get('id');
    if (!id) {
      setState({ phase: 'empty' });
      return;
    }
    let live = true;
    takeCapture(id)
      .then((c) => {
        if (!live) return;
        setState(c ? { phase: 'ready', capture: c } : { phase: 'empty' });
      })
      .catch(() => live && setState({ phase: 'empty' }));
    return () => {
      live = false;
    };
  }, []);

  if (state.phase === 'ready') {
    return (
      <CaptureStudio
        dataUrl={state.capture.dataUrl}
        width={state.capture.width}
        height={state.capture.height}
        filename={state.capture.filename}
        onClose={() => window.close()}
      />
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 bg-canvas px-6 text-center text-fg">
      {state.phase === 'loading' ? (
        <>
          <svg width="22" height="22" viewBox="0 0 24 24" className="animate-spin text-muted-soft" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-6.22-8.56" />
          </svg>
          <p className="text-[13px] text-muted">Opening your screenshot…</p>
        </>
      ) : (
        <>
          <p className="text-[14px] font-semibold">No screenshot to edit</p>
          <p className="max-w-[28ch] text-[12.5px] leading-snug text-muted">
            This editor window opens automatically after you take a capture from the SEO Console side panel.
          </p>
          <button
            type="button"
            onClick={() => window.close()}
            className="mt-1 rounded-lg bg-ink px-3 py-1.5 text-[12.5px] font-semibold text-on-ink hover:bg-ink-pressed"
          >
            Close
          </button>
        </>
      )}
    </div>
  );
}
