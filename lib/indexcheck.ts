import { cleanUrl, looseKey } from './url';

/** What the content script read on Google's results page. */
export type SerpReading =
  | { kind: 'results'; links: string[]; more: boolean }
  | { kind: 'empty' }
  | { kind: 'captcha' }
  | { kind: 'consent' }
  | { kind: 'unreadable' };

export type IndexState = 'found' | 'missing' | 'unsure' | 'captcha' | 'consent' | 'error';

/** The site: search for one address. hl=en so the "no results" sentence is always the same. */
export function siteSearchUrl(url: string): string {
  const q = `site:${cleanUrl(url).replace(/^https?:\/\//i, '')}`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}&hl=en`;
}

/**
 * site: matches every address that starts with this one, so results alone prove
 * nothing: the page itself has to be among them.
 */
export function judgeSerp(reading: SerpReading, url: string): IndexState {
  switch (reading.kind) {
    case 'results': {
      const key = looseKey(url);
      if (reading.links.some((l) => looseKey(l) === key)) return 'found';
      return reading.more ? 'unsure' : 'missing';
    }
    case 'empty':
      return 'missing';
    case 'unreadable':
      return 'error';
    default:
      return reading.kind;
  }
}
