import type { GoogleTag, GoogleTagSignals } from '../gtags/types';
import { detectGoogleTags } from '../gtags/detect';

const INLINE_CAP = 20000; // per-script char cap — gtag/GTM snippets are tiny

/** Gather Google-tag signals from the live DOM and detect the tags. */
export function collectGtags(doc: Document): GoogleTag[] {
  const scriptSrcs: string[] = [];
  const inlineScripts: string[] = [];
  doc.querySelectorAll('script').forEach((s) => {
    const src = s.getAttribute('src');
    if (src) {
      scriptSrcs.push(src);
      return;
    }
    const code = s.textContent;
    if (code && /gtag|dataLayer|GTM-|UA-|google_tag|analytics|AW-|DC-/.test(code)) {
      inlineScripts.push(code.length > INLINE_CAP ? code.slice(0, INLINE_CAP) : code);
    }
  });

  const frameSrcs: string[] = [];
  doc.querySelectorAll('iframe[src], noscript').forEach((el) => {
    if (el.tagName === 'IFRAME') {
      const src = el.getAttribute('src');
      if (src && src.includes('googletagmanager.com')) frameSrcs.push(src);
    } else {
      // GTM's <noscript> holds an ns.html iframe as raw text until activated.
      const html = el.textContent || '';
      if (html.includes('googletagmanager.com')) frameSrcs.push(html);
    }
  });

  const sig: GoogleTagSignals = { scriptSrcs, inlineScripts, frameSrcs };
  return detectGoogleTags(sig);
}
