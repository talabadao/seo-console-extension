import { cleanUrl, looseKey } from '../url';

export interface SitemapEntry {
  loc: string;
  lastmod: string | null;
}
export type ParsedSitemap = { kind: 'index' | 'urls'; entries: SitemapEntry[] };

export interface SitemapFile {
  url: string;
  /** The index that lists it; null for the ones the site declares. */
  parent: string | null;
  /** unread = not requested yet; invalid = answered, but not with a sitemap. */
  state: 'unread' | 'read' | 'missing' | 'failed' | 'invalid';
  status: number | null;
  kind: 'index' | 'urls' | null;
  urls: string[];
  lastmod: string | null;
}

export interface SitemapReport {
  /** Whether robots.txt names the sitemaps (otherwise the usual addresses were tried). */
  declared: boolean;
  files: SitemapFile[];
}

/** Read a sitemap, sitemap index or plain-text URL list. Null when it is none of these. */
export function parseSitemap(text: string): ParsedSitemap | null {
  const body = text.replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '');
  const root = body.match(/<(?:[\w-]+:)?(sitemapindex|urlset)\b/i)?.[1]?.toLowerCase();
  if (root) {
    const kind = root === 'sitemapindex' ? 'index' : 'urls';
    const block = new RegExp(`<((?:[\\w-]+:)?${kind === 'index' ? 'sitemap' : 'url'})(?:\\s[^>]*)?>([\\s\\S]*?)</\\1\\s*>`, 'gi');
    const entries: SitemapEntry[] = [];
    for (const m of body.matchAll(block)) {
      // Not <image:loc> or <video:…>: those are other addresses inside the same entry.
      const loc = tag(m[2]!, 'loc');
      if (loc) entries.push({ loc, lastmod: tag(m[2]!, 'lastmod') });
    }
    return { kind, entries };
  }
  if (/^\s*</.test(body)) return null;
  const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length || !lines.every((l) => /^https?:\/\/\S+$/i.test(l))) return null;
  return { kind: 'urls', entries: lines.map((loc) => ({ loc, lastmod: null })) };
}

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<(?:sm:|s:|ns\\d*:)?${name}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*</`, 'i'));
  const v = m?.[1]?.trim();
  return v ? unescapeXml(v) : null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unescapeXml(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) =>
    dec ? String.fromCodePoint(+dec) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[String(name).toLowerCase()] ?? all),
  );
}

export type Listing =
  | { match: 'listed' | 'canonical' | 'variant'; file: SitemapFile; loc: string }
  | { match: 'none'; complete: boolean };

/** Where the page is listed. A near miss (other protocol, www or slash) is reported as a variant. */
export function findInSitemaps(report: SitemapReport, page: string, canonical: string | null): Listing {
  const target = cleanUrl(page);
  const canon = canonical ? cleanUrl(canonical) : null;
  let byCanonical: Listing | null = null;
  let byVariant: Listing | null = null;
  const key = looseKey(page);
  const mayMatch = quickFilter(target);

  for (const file of report.files) {
    for (const loc of file.urls) {
      if (loc === target) return { match: 'listed', file, loc };
      if (canon && !byCanonical && loc === canon) byCanonical = { match: 'canonical', file, loc };
      if (!byVariant && mayMatch(loc) && looseKey(loc) === key) {
        // Same address, only written differently (percent-encoding): still listed.
        if (cleanUrl(loc) === target || sameDecoded(loc, target)) return { match: 'listed', file, loc };
        byVariant = { match: 'variant', file, loc };
      }
    }
  }
  return byCanonical ?? byVariant ?? { match: 'none', complete: report.files.every((f) => f.state !== 'unread') };
}

/** Skip URL parsing for entries that cannot be the page: sitemaps hold up to 50,000 of them. */
function quickFilter(url: string): (loc: string) => boolean {
  let segment = '';
  try {
    segment = new URL(url).pathname.split('/').filter(Boolean).pop() ?? '';
  } catch {
    return () => false;
  }
  if (!segment) return (loc) => loc.length <= url.length + 5;
  return segment.includes('%') ? () => true : (loc) => loc.includes(segment);
}

function sameDecoded(a: string, b: string): boolean {
  try {
    return decodeURI(a) === decodeURI(b);
  } catch {
    return false;
  }
}

/** The newest date among the entries, as written. */
export function newest(entries: SitemapEntry[]): string | null {
  let best: string | null = null;
  let time = -Infinity;
  for (const e of entries) {
    const t = e.lastmod ? Date.parse(e.lastmod) : NaN;
    if (t > time) {
      time = t;
      best = e.lastmod;
    }
  }
  return best;
}
