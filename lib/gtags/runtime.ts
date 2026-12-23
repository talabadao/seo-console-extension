// Bridge to Google's tag runtime, which lives in the page's own JavaScript world.
// tags.content.ts (MAIN world) answers; the content script asks. Events are
// dispatched synchronously, so the answer arrives before the call returns.
// The page could forge an answer: it is only displayed, and parsed defensively.

export const ASK_EVENT = 'seo-console:tags-ask';
export const ANSWER_EVENT = 'seo-console:tags-answer';

export type RuntimeQuestion = { kind: 'parents' } | { kind: 'variables'; container: string; names: string[] };

/** Ask the page's tag runtime; returns string pairs, or {} when it has no answer. */
export function askRuntime(question: RuntimeQuestion): Record<string, string> {
  let answer: unknown = null;
  const onAnswer = (e: Event) => {
    try {
      answer = JSON.parse(String((e as CustomEvent).detail));
    } catch {
      /* not ours */
    }
  };
  document.addEventListener(ANSWER_EVENT, onAnswer);
  document.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: JSON.stringify(question) }));
  document.removeEventListener(ANSWER_EVENT, onAnswer);
  if (!answer || typeof answer !== 'object') return {};
  return Object.fromEntries(Object.entries(answer).filter((e): e is [string, string] => typeof e[1] === 'string'));
}
