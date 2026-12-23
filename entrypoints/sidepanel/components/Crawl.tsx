import React from 'react';
import type { PageReport } from '@/lib/types';
import type { RobotsReport } from '@/lib/audit/types';
import { robotsDirectives } from '@/lib/audit/directives';
import { findInSitemaps, type SitemapFile } from '@/lib/audit/sitemap';
import { pathOf, shortUrl } from '@/lib/url';
import { SITEMAP_BATCH, type SitemapState } from '../sitemaps';
import { Section, type OpenState } from './Section';
import { cn, CopyButton, focusRing, listClass, MoreList, Pill, Say, statusTone, TextButton, type Tone } from './ui';

const num = (n: number) => n.toLocaleString('en-US');
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

// ── robots.txt ──────────────────────────────────────────────────────────────
export function RobotsSection({ robots, loading, ...s }: OpenState & { robots: RobotsReport | null; loading: boolean }) {
  if (!robots) {
    return <Section id="robots" label="robots.txt" value={<Muted>{loading ? 'Reading…' : 'Couldn’t be read'}</Muted>} {...s} />;
  }
  if (!robots.found) {
    // Google treats "not there" as open, but a server error as closed for now.
    const down = robots.status == null || robots.status >= 500 || robots.status === 429;
    return (
      <Section
        id="robots"
        label="robots.txt"
        value={down ? <Say tone="bad">Couldn’t be read</Say> : <Muted>No file</Muted>}
        sub={
          <>
            {robots.status != null && <Pill tone={down ? 'bad' : 'none'}>{robots.status}</Pill>}
            <span>{down ? 'Google may stop crawling while this lasts' : 'Every page may be crawled'}</span>
          </>
        }
        {...s}
      />
    );
  }
  const blocked = robots.bots.filter((b) => !b.allowed && b.name !== 'Googlebot');
  return (
    <Section
      id="robots"
      label="robots.txt"
      value={<Say tone={robots.allowed ? 'good' : 'bad'}>{robots.allowed ? 'Googlebot allowed' : 'Googlebot blocked'}</Say>}
      sub={
        <>
          {robots.matchedRule ? (
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-body">{robots.matchedRule}</span>
          ) : (
            <span className="min-w-0 flex-1 truncate">No rule for this page</span>
          )}
          {blocked.length > 0 && (
            <Say tone="warn" className="shrink-0">
              {blocked.length === 1 ? `${blocked[0]!.name} blocked` : `${blocked.length} other bots blocked`}
            </Say>
          )}
        </>
      }
      {...s}
    >
      <div className="space-y-2">
        <FileRow status={robots.status} url={robots.url} />
        <div className={listClass}>
          <div className="grid grid-cols-[1fr_1fr_52px] gap-2 px-2.5 py-1.5 text-[11px] text-muted">
            <span>Can crawl this page</span>
            <span>Rule that decides</span>
            <span />
          </div>
          {robots.bots.map((b) => (
            <div key={b.name} className="grid min-h-8 grid-cols-[1fr_1fr_52px] items-center gap-2 px-2.5 py-1 text-[12px]">
              <span className="truncate font-medium text-fg">{b.name}</span>
              <span className={cn('break-all', b.rule ? 'font-mono text-[11px] text-body' : 'text-muted')}>{b.rule ?? 'None'}</span>
              <Say tone={b.allowed ? 'good' : b.name === 'Googlebot' ? 'bad' : 'warn'} className="text-right">{b.allowed ? 'Allowed' : 'Blocked'}</Say>
            </div>
          ))}
        </div>
        {robots.text.trim() ? <RobotsFile robots={robots} /> : <p className="px-1 text-[12px] text-muted">The file is empty.</p>}
      </div>
    </Section>
  );
}

const MAX_LINES = 2000;

/** The file itself, scrolled to the line that decides for Googlebot. */
function RobotsFile({ robots }: { robots: RobotsReport }) {
  const box = React.useRef<HTMLDivElement>(null);
  const hit = React.useRef<HTMLDivElement>(null);
  const lines = robots.text.replace(/\s+$/, '').split(/\r?\n/);
  React.useLayoutEffect(() => {
    if (box.current && hit.current) box.current.scrollTop = hit.current.offsetTop - box.current.clientHeight / 3;
  }, [robots.text, robots.matchedLine]);
  const wide = String(Math.min(lines.length, MAX_LINES)).length;
  return (
    <div
      ref={box}
      tabIndex={0}
      aria-label="robots.txt content"
      className={cn(
        'relative max-h-72 overflow-y-auto rounded-lg border border-hairline bg-card py-1.5 font-mono text-[11px] leading-[1.7]',
        focusRing,
      )}
    >
      {lines.slice(0, MAX_LINES).map((l, i) => {
        const on = i + 1 === robots.matchedLine;
        return (
          <div key={i} ref={on ? hit : undefined} className={cn('flex gap-2.5 px-2.5', on && (robots.allowed ? 'bg-success-soft' : 'bg-error-soft'))}>
            <span className="tnum shrink-0 select-none text-right text-muted-soft" style={{ width: `${wide}ch` }}>
              {i + 1}
            </span>
            <span
              className={cn(
                'min-w-0 flex-1 whitespace-pre-wrap break-all',
                on ? cn('font-semibold', robots.allowed ? 'text-success' : 'text-error') : /^\s*(user-agent|sitemap)/i.test(l) ? 'text-fg' : 'text-muted',
              )}
            >
              {l || '\u00a0'}
            </span>
          </div>
        );
      })}
      {lines.length > MAX_LINES && <div className="px-2.5 pt-1 font-sans text-muted">{num(lines.length - MAX_LINES)} more lines in the file</div>}
    </div>
  );
}

// ── Sitemaps ────────────────────────────────────────────────────────────────
export function SitemapSection({
  report,
  sitemaps,
  failed,
  ...s
}: OpenState & { report: PageReport; sitemaps: SitemapState; failed: boolean }) {
  const { report: maps, reading, readMore } = sitemaps;
  const page = report.http.finalUrl;
  const listing = React.useMemo(
    () => (maps ? findInSitemaps(maps, page, report.meta.canonical) : null),
    [maps, page, report.meta.canonical],
  );

  if (!maps || !listing) {
    return <Section id="sitemap" label="Sitemap" value={<Muted>{failed ? 'Couldn’t be read' : 'Reading…'}</Muted>} {...s} />;
  }
  if (!maps.files.length) {
    return (
      <Section
        id="sitemap"
        label="Sitemap"
        value={<Say tone="warn">None found</Say>}
        sub="Not named in robots.txt, and not at /sitemap.xml"
        {...s}
      />
    );
  }

  const noindex = !robotsDirectives(report.meta.robots, report.http.xRobotsTag).index;
  const read = maps.files.filter((f) => f.state === 'read');
  const unread = maps.files.filter((f) => f.state === 'unread').length;
  const missing = maps.files.filter((f) => f.state === 'missing').length;
  const broken = maps.files.filter((f) => f.state === 'failed' || f.state === 'invalid').length;
  const urls = maps.files.reduce((n, f) => n + f.urls.length, 0);
  const first = maps.files[0]!;
  const roots = maps.files.filter((f) => !f.parent).length;
  const [tone, text] = verdict();

  function verdict(): [Tone, string] {
    if (listing!.match === 'listed') return noindex ? ['warn', 'Listed, but noindex'] : ['good', 'This page is listed'];
    if (listing!.match === 'canonical') return ['good', 'Its canonical is listed'];
    if (listing!.match === 'variant') return ['warn', 'Listed under another version'];
    if (reading) return ['none', 'Reading…'];
    if (!read.length) return ['bad', 'Couldn’t be read'];
    // Not everything was read, so "not listed" would be a guess.
    if (unread) return ['none', 'Not in the files read so far'];
    if (broken || missing) return ['warn', 'Not in the files that work'];
    return noindex ? ['none', 'Not listed'] : ['warn', 'This page is not listed'];
  }

  return (
    <Section
      id="sitemap"
      label="Sitemap"
      value={<Say tone={tone}>{text}</Say>}
      sub={
        <>
          <FileStatus file={first} />
          <span className="min-w-0 flex-1 truncate text-body">
            {pathOf(first.url, page)}
            {roots > 1 && ` and ${roots - 1} more`}
          </span>
          <span className="tnum shrink-0">
            {plural(urls, 'URL')}
            {missing + broken > 0 && (
              <>
                , <span className="font-medium text-error">{plural(missing + broken, 'broken file')}</span>
              </>
            )}
          </span>
        </>
      }
      {...s}
    >
      <div className="space-y-2">
        {listing.match === 'variant' && (
          <p className="px-1 text-[12px] leading-snug text-warning">
            The sitemap lists <span className="break-all">{listing.loc}</span>
          </p>
        )}
        {first.kind === 'index' && roots === 1 && <FileRow status={first.status} url={first.url} />}
        <Files files={maps.files.filter((f) => !(roots === 1 && f === first && f.kind === 'index'))} page={page} here={listing.match === 'none' ? null : listing.file} />
        {unread > 0 && (
          <div className="flex items-center justify-between px-1 text-[12px] text-muted">
            <span className="tnum">
              {num(maps.files.length - unread)} of {plural(maps.files.length, 'file')} read
            </span>
            {reading ? <span>Reading…</span> : <TextButton onClick={readMore}>Read {Math.min(unread, SITEMAP_BATCH)} more</TextButton>}
          </div>
        )}
      </div>
    </Section>
  );
}

function Files({ files, page, here }: { files: SitemapFile[]; page: string; here: SitemapFile | null }) {
  // The file with this page first, then the broken ones, then the order the site gives.
  const rank = (f: SitemapFile) => (f === here ? 0 : f.state === 'missing' || f.state === 'failed' || f.state === 'invalid' ? 1 : 2);
  const sorted = [...files].sort((a, b) => rank(a) - rank(b));
  return (
    <MoreList
      items={sorted}
      first={12}
      render={(f) => (
        <div key={f.url} className="flex items-center gap-2 px-2.5 py-2">
          <FileStatus file={f} />
          <div className="min-w-0 flex-1">
            <div title={f.url} className="truncate text-[12.5px] font-medium text-fg">
              {pathOf(f.url, page)}
            </div>
            <div className={cn('tnum truncate text-[11px]', rank(f) === 1 ? 'text-error' : 'text-muted')}>{describe(f)}</div>
          </div>
          {f === here && <Say tone="good">This page</Say>}
          <CopyButton value={f.url} title="Copy URL" />
        </div>
      )}
    />
  );
}

function describe(f: SitemapFile): string {
  const date = f.lastmod ? day(f.lastmod) : null;
  const changed = date ? `, changed ${date}` : '';
  switch (f.state) {
    case 'read':
      return f.kind === 'index' ? `Sitemap index${changed}` : `${plural(f.urls.length, 'URL')}${changed}`;
    case 'missing':
      return f.parent ? 'Listed in the index, but missing' : 'Named in robots.txt, but missing';
    case 'invalid':
      return 'Opens, but isn’t a sitemap';
    case 'failed':
      return f.status ? 'The server refused or failed' : 'No answer';
    default:
      return `Not read yet${changed}`;
  }
}

/** Dates as written in the sitemap, without shifting them to the viewer's time zone. */
function day(value: string): string | null {
  const iso = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  const d = new Date(iso ? `${iso}T00:00:00Z` : value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function FileStatus({ file }: { file: SitemapFile }) {
  if (file.state === 'unread') return <Pill tone="none">…</Pill>;
  return <Pill tone={file.state === 'read' ? 'good' : file.state === 'invalid' ? 'warn' : 'bad'}>{file.status ?? 'ERR'}</Pill>;
}

// ── shared ──────────────────────────────────────────────────────────────────
function FileRow({ status, url }: { status: number | null; url: string }) {
  return (
    <div className="flex min-h-9 items-center gap-2 rounded-lg border border-hairline bg-card px-2.5">
      <Pill tone={statusTone(status)}>{status ?? 'ERR'}</Pill>
      <span title={url} className="min-w-0 flex-1 truncate text-[12px] font-medium text-fg">
        {shortUrl(url)}
      </span>
      <a href={url} target="_blank" rel="noreferrer" className={cn('rounded text-[11.5px] font-medium text-accent hover:underline', focusRing)}>
        Open
      </a>
      <CopyButton value={url} title="Copy URL" />
    </div>
  );
}

const Muted = ({ children }: { children: React.ReactNode }) => <span className="text-[12px] text-muted">{children}</span>;
