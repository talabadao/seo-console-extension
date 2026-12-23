import React from 'react';
import { siteSearchUrl, type IndexState } from '@/lib/indexcheck';
import { useIndexCheck } from '../indexChecks';
import { cn, focusRing, Pill, Spinner, type Tone } from './ui';

const BUTTON =
  'inline-flex h-5 items-center whitespace-nowrap rounded-md border border-hairline bg-card px-1.5 text-[11px] font-semibold text-fg hover:bg-hover';

interface View {
  label: string;
  /** No tone: drawn as a button, because it asks for a click. */
  tone?: Tone;
  tip: string;
}

function view(state: IndexState, noindex: boolean, canonicalElsewhere: boolean, at: string): View {
  switch (state) {
    case 'found':
      return noindex
        ? { label: 'Still indexed', tone: 'warn', tip: 'The page now says noindex, but Google hasn’t dropped it yet.' }
        : { label: 'Indexed', tone: 'good', tip: `Found with site: at ${at}. Click to open the search.` };
    case 'missing':
      if (noindex) return { label: 'Not indexed', tone: 'none', tip: 'Not on Google, as expected: the page says noindex.' };
      return {
        label: 'Not found',
        tone: 'bad',
        tip: canonicalElsewhere
          ? 'site: found nothing. Google may index the canonical URL instead of this one.'
          : 'site: found nothing. It can miss pages, so confirm in Search Console.',
      };
    case 'unsure':
      return {
        label: 'Not sure',
        tone: 'warn',
        tip: 'Google has pages under this address, but this one isn’t in the first results. Click to look.',
      };
    case 'captcha':
      return { label: 'Verify', tip: 'Google wants to check you are human. Click to solve it, then check again.' };
    case 'consent':
      return { label: 'Verify', tip: 'Google asks about cookies first. Click to answer, then check again.' };
    default:
      return { label: 'Try again', tip: 'Couldn’t read Google’s results this time.' };
  }
}

/** Whether Google really has this page: one site: search, only when asked for. */
export function IndexPill({
  tabId,
  url,
  noindex,
  canonicalElsewhere,
}: {
  tabId: number;
  url: string;
  noindex: boolean;
  canonicalElsewhere: boolean;
}) {
  const { check, run, reset } = useIndexCheck(tabId, url);
  const tipId = React.useId();

  if (check.state === 'busy') {
    return (
      <span role="status" className="flex h-5 shrink-0 items-center gap-1 text-[11.5px] text-muted">
        <Spinner size={12} />
        Checking
      </span>
    );
  }

  const openSearch = () => void chrome.tabs.create({ url: siteSearchUrl(url) });
  const v: View =
    check.state === 'none' || !('at' in check)
      ? { label: 'Check index', tip: 'Search Google for this page with site:' }
      : view(check.state, noindex, canonicalElsewhere, check.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  const click = () => {
    if (check.state === 'none' || check.state === 'error') return void run();
    if (check.state === 'captcha' || check.state === 'consent') reset();
    openSearch();
  };

  return (
    <span className="group/tip relative flex shrink-0">
      <button type="button" onClick={click} aria-describedby={tipId} className={cn('rounded-md', focusRing)}>
        {v.tone ? <Pill tone={v.tone}>{v.label}</Pill> : <span className={BUTTON}>{v.label}</span>}
      </button>
      <span
        role="tooltip"
        id={tipId}
        className="pointer-events-none invisible absolute right-0 top-[calc(100%+7px)] z-20 w-[232px] rounded-lg bg-ink px-2.5 py-2 text-[11.5px] leading-snug text-on-ink opacity-0 transition-opacity duration-150 group-focus-within/tip:visible group-focus-within/tip:opacity-100 group-hover/tip:visible group-hover/tip:opacity-100"
      >
        <span className="absolute -top-1 right-5 h-2 w-2 rotate-45 bg-ink" />
        {v.tip}
      </span>
    </span>
  );
}
