import { defineContentScript } from '#imports';
import { ANSWER_EVENT, ASK_EVENT, type RuntimeQuestion } from '@/lib/gtags/runtime';

// Runs in the page's MAIN world to read what Google's tag runtime recorded. It
// only answers when the extension asks and never changes page state.

interface TagRuntime {
  google_tag_data?: { tidr?: { container?: Record<string, { parent?: { ctid?: unknown } }> } };
  google_tag_manager?: Record<string, { dataLayer?: { get?: (name: string) => unknown } }>;
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  world: 'MAIN',
  main() {
    document.addEventListener(ASK_EVENT, (e) => {
      let answer: Record<string, unknown> = {};
      try {
        answer = read(JSON.parse(String((e as CustomEvent).detail)) as RuntimeQuestion);
      } catch {
        /* runtime missing or shaped differently: no answer */
      }
      document.dispatchEvent(new CustomEvent(ANSWER_EVENT, { detail: JSON.stringify(answer) }));
    });
  },
});

function read(q: RuntimeQuestion): Record<string, unknown> {
  const w = window as unknown as TagRuntime;
  const out: Record<string, unknown> = {};
  if (q.kind === 'parents') {
    for (const [id, c] of Object.entries(w.google_tag_data?.tidr?.container ?? {})) {
      if (typeof c?.parent?.ctid === 'string') out[id] = c.parent.ctid;
    }
  } else {
    // GTM's own lookup, so the value is exactly what its tags receive.
    const layer = w.google_tag_manager?.[q.container]?.dataLayer;
    for (const name of q.names) {
      const v = layer?.get?.(name);
      if (typeof v === 'string' || typeof v === 'number') out[name] = String(v);
    }
  }
  return out;
}
