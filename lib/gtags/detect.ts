import type { GoogleTag, GoogleTagSignals, GoogleTagType, GoogleTagVia, TagRef } from './types';

// Id shapes. Kept tight (upper-case, bounded length) to avoid unrelated strings.
const PATTERNS: { type: GoogleTagType; re: RegExp }[] = [
  { type: 'gtm', re: /\bGTM-[A-Z0-9]{4,10}\b/g },
  { type: 'gt', re: /\bGT-[A-Z0-9]{6,12}\b/g },
  { type: 'ga4', re: /\bG-(?!RECAPTCHA)[A-Z0-9]{8,12}\b/g },
  { type: 'ads', re: /\bAW-\d{6,14}\b/g },
  { type: 'floodlight', re: /\bDC-\d{5,14}\b/g },
  { type: 'ua', re: /\bUA-\d{4,12}-\d{1,4}\b/g },
];

export const TYPE_ORDER: GoogleTagType[] = ['gtm', 'gt', 'ga4', 'ads', 'floodlight', 'ua'];
const STRENGTH: Record<GoogleTagVia, number> = { hit: 3, script: 2, noscript: 1, inline: 0 };

export const tagKey = (t: TagRef) => `${t.type}:${t.id}`;

export function compareTags(a: TagRef, b: TagRef): number {
  return TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.id.localeCompare(b.id);
}

/** Every Google tag id written out in a piece of text, de-duplicated. */
export function idsInText(text: string): TagRef[] {
  const out = new Map<string, TagRef>();
  for (const { type, re } of PATTERNS) {
    for (const m of text.matchAll(re)) out.set(`${type}:${m[0]}`, { type, id: m[0] });
  }
  return [...out.values()];
}

/**
 * The tag a measurement request belongs to. Google Ads tags usually leave no
 * script element behind, so their requests are the only on-page evidence, and
 * those carry the bare conversion id in the path rather than an AW- id.
 */
export function tagFromHit(raw: string): TagRef | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const tid = u.searchParams.get('tid') ?? '';
  // GA4 hits keep this path even through a first-party server container.
  if (/\/g\/(s\/)?collect$/.test(u.pathname) && /^G-[A-Z0-9]{8,12}$/.test(tid)) return { type: 'ga4', id: tid };
  if (/(^|\.)google-analytics\.com$/.test(u.hostname) && /collect$/.test(u.pathname) && /^UA-\d+-\d+$/.test(tid)) {
    return { type: 'ua', id: tid };
  }
  const google = /(^|\.)(google\.[a-z.]+|googleadservices\.com|doubleclick\.net)$/.test(u.hostname);
  if (!google) return null;
  const ads = /\/(?:pagead\/(?:viewthroughconversion|conversion|1p-conversion|1p-user-list)|rmkt\/collect)\/(\d{6,14})\b/.exec(u.pathname);
  if (ads) return { type: 'ads', id: `AW-${ads[1]}` };
  if (/^AW-\d{6,14}$/.test(tid)) return { type: 'ads', id: tid };
  const src = /[;?&]src=(\d{5,14})\b/.exec(raw);
  if (src && /\/activityi?[;/]/.test(u.pathname)) return { type: 'floodlight', id: `DC-${src[1]}` };
  return null;
}

/** Detect the Google tags on a page. Pure and DOM-free. */
export function detectGoogleTags(sig: GoogleTagSignals): GoogleTag[] {
  const out = new Map<string, GoogleTag>();
  const add = (ref: TagRef, via: GoogleTagVia, src?: string, direct?: boolean) => {
    const key = tagKey(ref);
    const prev = out.get(key);
    const next: GoogleTag = {
      ...ref,
      via: prev && STRENGTH[prev.via] >= STRENGTH[via] ? prev.via : via,
      src: prev?.src ?? src,
    };
    if (prev?.direct || direct) next.direct = true;
    if (ref.type === 'ua') next.deprecated = true;
    out.set(key, next);
  };

  for (const code of sig.inlineScripts) for (const ref of idsInText(code)) add(ref, 'inline');
  for (const html of sig.frameSrcs) for (const ref of idsInText(html)) add(ref, 'noscript');
  for (const src of sig.scriptSrcs) {
    // A container adds cx=c to the gtag.js it loads; the site's own snippet has no cx.
    const direct = /\/gtag\/js\?/.test(src) && !/[?&]cx=c\b/.test(src);
    for (const ref of idsInText(src)) add(ref, 'script', src, direct);
  }
  for (const url of sig.requestUrls) {
    const ref = tagFromHit(url);
    if (ref) add(ref, 'hit');
  }
  return [...out.values()].sort(compareTags);
}
