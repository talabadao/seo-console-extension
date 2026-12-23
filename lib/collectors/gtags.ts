import type { GoogleTag } from '../gtags/types';
import { detectGoogleTags } from '../gtags/detect';

const INLINE_CAP = 20000; // per-script char cap — gtag/GTM snippets are tiny

/** Gather Google-tag signals from the live page and detect the tags. */
export function collectGtags(doc: Document): GoogleTag[] {
  const scriptSrcs: string[] = [];
  const inlineScripts: string[] = [];
  doc.querySelectorAll('script').forEach((s) => {
    const src = s.getAttribute('src');
    if (src) {
      scriptSrcs.push(absolute(src, doc.baseURI));
      return;
    }
    const code = s.textContent;
    if (code && /gtag|dataLayer|GTM-|GT-|UA-|google_tag|analytics|AW-|DC-/.test(code)) {
      inlineScripts.push(code.slice(0, INLINE_CAP));
    }
  });

  const frameSrcs: string[] = [];
  doc.querySelectorAll('iframe[src], noscript').forEach((el) => {
    // GTM's <noscript> holds an ns.html iframe as raw text when scripts run.
    const text = (el.tagName === 'IFRAME' ? el.getAttribute('src') : el.textContent) || '';
    if (text.includes('googletagmanager.com')) frameSrcs.push(text);
  });

  return detectGoogleTags({ scriptSrcs, inlineScripts, frameSrcs, requestUrls: requestUrls() });
}

function requestUrls(): string[] {
  try {
    return performance.getEntriesByType('resource').map((e) => e.name);
  } catch {
    return [];
  }
}

function absolute(src: string, base: string): string {
  try {
    return new URL(src, base).href;
  } catch {
    return src;
  }
}
