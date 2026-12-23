import React from 'react';
import { newest, parseSitemap, type SitemapFile, type SitemapReport } from '@/lib/audit/sitemap';

const CONCURRENCY = 5;
const TIMEOUT_MS = 12000;
/** Files read per go; the rest wait for a click so a huge site stays quick. */
export const SITEMAP_BATCH = 30;
const CACHE_MAX_URLS = 300_000;

// Pages of one site share their sitemaps, so moving between them costs no requests.
const cache = new Map<string, SitemapFile>();
/** Files an index lists, by the index's address. */
const childrenOf = new Map<string, SitemapFile[]>();
let cachedUrls = 0;

export function clearSitemapCache(): void {
  cache.clear();
  childrenOf.clear();
  cachedUrls = 0;
}

const unread = (url: string, parent: string | null, lastmod: string | null = null): SitemapFile => ({
  url,
  parent,
  state: 'unread',
  status: null,
  kind: null,
  urls: [],
  lastmod,
});

/** The sitemaps robots.txt names, or the usual addresses when it names none. */
export async function firstReport(declared: string[], origin: string): Promise<SitemapReport> {
  const named = [...new Set(declared.map((u) => absolute(u, origin)).filter((u): u is string => !!u))];
  if (named.length) return { declared: true, files: named.map((u) => unread(u, null)) };
  for (const path of ['/sitemap.xml', '/sitemap_index.xml']) {
    const file = await readFile(unread(origin + path, null));
    if (file.file.state === 'read') return { declared: false, files: [file.file, ...file.children] };
  }
  return { declared: false, files: [] };
}

/** Read up to a batch of files, following sitemap indexes, reporting as they arrive. */
export async function readBatch(
  report: SitemapReport,
  onProgress: (r: SitemapReport) => void,
  isCurrent: () => boolean,
): Promise<SitemapReport> {
  let files = report.files;
  let left = SITEMAP_BATCH;
  while (left > 0 && isCurrent()) {
    const next = files.filter((f) => f.state === 'unread').slice(0, Math.min(CONCURRENCY, left));
    if (!next.length) break;
    left -= next.length;
    const done = await Promise.all(next.map(readFile));
    const byUrl = new Map(done.map((d) => [d.file.url, d]));
    const known = new Set(files.map((f) => f.url));
    files = files.flatMap((f) => {
      const d = byUrl.get(f.url);
      if (!d) return [f];
      const fresh = d.children.filter((c) => !known.has(c.url) && known.add(c.url));
      return [d.file, ...fresh];
    });
    if (isCurrent()) onProgress({ ...report, files });
  }
  return { ...report, files };
}

async function readFile(f: SitemapFile): Promise<{ file: SitemapFile; children: SitemapFile[] }> {
  const hit = cache.get(f.url);
  if (hit) return withChildren({ ...hit, parent: f.parent, lastmod: f.lastmod ?? hit.lastmod });
  let file: SitemapFile;
  try {
    const res = await fetch(f.url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) {
      const gone = res.status === 404 || res.status === 410;
      return { file: { ...f, state: gone ? 'missing' : 'failed', status: res.status }, children: [] };
    }
    const parsed = parseSitemap(await bodyText(res));
    file = parsed
      ? {
          ...f,
          state: 'read',
          status: res.status,
          kind: parsed.kind,
          urls: parsed.kind === 'urls' ? parsed.entries.map((e) => e.loc) : [],
          lastmod: f.lastmod ?? newest(parsed.entries),
        }
      : { ...f, state: 'invalid', status: res.status };
    if (cachedUrls + file.urls.length > CACHE_MAX_URLS) clearSitemapCache();
    if (parsed) {
      cache.set(f.url, file);
      cachedUrls += file.urls.length;
    }
    if (parsed?.kind === 'index') childrenOf.set(f.url, parsed.entries.map((e) => unread(e.loc, f.url, e.lastmod)));
  } catch {
    return { file: { ...f, state: 'failed' }, children: [] };
  }
  return withChildren(file);
}

const withChildren = (file: SitemapFile) => ({ file, children: file.kind === 'index' ? (childrenOf.get(file.url) ?? []) : [] });

/** Decompress .xml.gz files the server sends as plain downloads. */
async function bodyText(res: Response): Promise<string> {
  const buf = await res.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
  if (head[0] !== 0x1f || head[1] !== 0x8b) return new TextDecoder().decode(buf);
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

function absolute(u: string, origin: string): string | null {
  try {
    const url = new URL(u, origin);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export interface SitemapState {
  report: SitemapReport | null;
  reading: boolean;
  readMore: () => void;
}

/** Reads the sitemaps once robots.txt is known. `key` identifies the page analysis. */
export function useSitemaps(key: number | null, declared: string[] | null, origin: string): SitemapState {
  const [state, setState] = React.useState<{ key: number | null; report: SitemapReport | null; reading: boolean }>({
    key: null,
    report: null,
    reading: false,
  });
  const current = React.useRef<number | null>(null);
  current.current = key;

  const read = React.useCallback(async (k: number, load: () => Promise<SitemapReport>) => {
    const live = () => current.current === k;
    const put = (report: SitemapReport | null, reading: boolean) => live() && setState({ key: k, report, reading });
    const from = await load();
    put(from.files.length ? from : null, true);
    put(await readBatch(from, (r) => put(r, true), live), false);
  }, []);

  const ready = key != null && declared != null && !!origin;
  React.useEffect(() => {
    if (!ready) return;
    setState({ key, report: null, reading: true });
    void read(key, () => firstReport(declared, origin));
    // The analysis key changes whenever its robots.txt or origin can.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, read]);

  const mine = state.key === key && key != null;
  const report = mine ? state.report : null;
  const reading = mine ? state.reading : true;
  const readMore = React.useCallback(() => {
    if (key == null || !report || reading) return;
    setState((s) => ({ ...s, reading: true }));
    void read(key, async () => report);
  }, [key, report, reading, read]);

  return { report, reading, readMore };
}
