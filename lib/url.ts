const TRACKING =
  /^(utm_\w+|gclid|gclsrc|gbraid|wbraid|gad_source|gad_campaignid|dclid|fbclid|msclkid|yclid|ttclid|mc_cid|mc_eid|srsltid|_gl)$/i;

/** The address without its #fragment and campaign parameters. */
export function cleanUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    // Only rewrite the query when needed: URLSearchParams re-encodes what it touches.
    const tracked = [...u.searchParams.keys()].filter((k) => TRACKING.test(k));
    for (const k of tracked) u.searchParams.delete(k);
    return u.href;
  } catch {
    return url;
  }
}

/** One key for http/https, www, trailing slash and percent-encoding variants of an address. */
export function looseKey(url: string): string {
  try {
    const u = new URL(cleanUrl(url));
    const path = u.pathname.replace(/\/+$/, '');
    return u.host.replace(/^www\./, '') + decode(path) + decode(u.search);
  } catch {
    return url;
  }
}

/** same = one address; params = same path, other query; variant = differs by protocol, www or slash. */
export type UrlMatch = 'same' | 'params' | 'variant' | 'other';

export function compareUrls(page: string, other: string): UrlMatch {
  const a = cleanUrl(page);
  const b = cleanUrl(other);
  if (a === b) return 'same';
  try {
    const x = new URL(a);
    const y = new URL(b);
    if (x.origin === y.origin && x.pathname === y.pathname) {
      return decode(x.search) === decode(y.search) ? 'same' : 'params';
    }
    if (x.origin === y.origin && decode(x.pathname) === decode(y.pathname) && x.search === y.search) return 'same';
  } catch {
    return 'other';
  }
  return looseKey(a) === looseKey(b) ? 'variant' : 'other';
}

/** host/path for display, without the protocol. */
export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/^([^/?#]+)\/$/, '$1');
}

/** Path and query, for lists where the host is already known. */
export function pathOf(url: string, base?: string): string {
  try {
    const u = new URL(url);
    if (base && new URL(base).host !== u.host) return shortUrl(url);
    return u.pathname + u.search;
  } catch {
    return url;
  }
}

function decode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
