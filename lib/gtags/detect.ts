import type { GoogleTag, GoogleTagSignals, GoogleTagType, GoogleTagVia } from './types';

// Id shapes. Kept deliberately tight to avoid matching unrelated strings.
const PATTERNS: { type: GoogleTagType; re: RegExp; deprecated?: boolean }[] = [
  { type: 'gtm', re: /\bGTM-[A-Z0-9]{4,10}\b/g },
  { type: 'ga4', re: /\bG-[A-Z0-9]{8,12}\b/g },
  { type: 'ua', re: /\bUA-\d{4,12}-\d{1,4}\b/g, deprecated: true },
  { type: 'ads', re: /\bAW-\d{6,14}\b/g },
  { type: 'floodlight', re: /\bDC-\d{5,14}\b/g },
];

interface Found {
  type: GoogleTagType;
  id: string;
  via: GoogleTagVia;
  deprecated?: boolean;
}

function scan(text: string, via: GoogleTagVia, out: Map<string, Found>) {
  if (!text) return;
  for (const { type, re, deprecated } of PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const id = m[0];
      const key = `${type}:${id}`;
      const prev = out.get(key);
      // A src/noscript sighting is stronger evidence than inline text; keep the first
      // strong `via` we see, but let a later strong one replace an inline one.
      if (!prev || (prev.via === 'inline' && via !== 'inline')) {
        out.set(key, { type, id, via, deprecated });
      }
    }
  }
}

/** Detect Google tags from page signals. Pure + DOM-free for easy testing. */
export function detectGoogleTags(sig: GoogleTagSignals): GoogleTag[] {
  const out = new Map<string, Found>();

  for (const src of sig.frameSrcs) scan(src, 'noscript', out);
  for (const src of sig.scriptSrcs) scan(src, 'script', out);
  for (const code of sig.inlineScripts) scan(code, 'inline', out);

  const order: GoogleTagType[] = ['gtm', 'ga4', 'ua', 'ads', 'floodlight'];
  return [...out.values()].sort((a, b) => {
    const t = order.indexOf(a.type) - order.indexOf(b.type);
    return t !== 0 ? t : a.id.localeCompare(b.id);
  });
}
