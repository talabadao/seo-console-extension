import React from 'react';
import type { ImageInfo, LinkInfo, PageReport, SchemaItem } from '@/lib/types';
import type { AuditResult, DiffRow, LinkResult, ProbeState } from '@/lib/audit/types';
import { summarizeDiff } from '@/lib/audit/diff';
import { schemaViews, type SchemaView } from '@/lib/schema-view';
import { getSettings } from '@/lib/settings';
import { compareUrls, pathOf } from '@/lib/url';
import { onLinkEvents, startLinkCheck } from '../analyze';
import { Section, type OpenState } from './Section';
import { cn, CopyButton, focusRing, listClass, LocateButton, MoreList, Pill, Say, TextButton, useHighlight, type Tone } from './ui';

type Props = OpenState & { report: PageReport };
const num = (n: number) => n.toLocaleString('en-US');
const Muted = ({ children }: { children: React.ReactNode }) => <span className="truncate text-[12px] text-muted">{children}</span>;

// ── Images ──────────────────────────────────────────────────────────────────
type ImgFilter = 'noalt' | 'all' | 'nodim' | 'large';
const THUMBS = 7;
const noDimensions = (i: ImageInfo) => i.widthAttr == null || i.heightAttr == null;

export function ImagesSection({ report, ...s }: Props) {
  const { images } = report;
  if (!images.length) return <Section id="images" label="Images" count={0} value={<Muted>None on this page</Muted>} {...s} />;
  const noAlt = images.filter((i) => !i.hasAltAttr);
  const strip = noAlt.length ? noAlt : images;
  return (
    <Section
      id="images"
      label="Images"
      count={images.length}
      value={noAlt.length ? <Say tone="warn">{noAlt.length} missing alt</Say> : <Say tone="good">All have alt</Say>}
      below={<Thumbs images={strip} />}
      {...s}
    >
      <ImagesDetail key={report.collectedAt} images={images} noAlt={noAlt.length} />
    </Section>
  );
}

/** The images that need alt text (or simply the first ones), each one a jump to its place on the page. */
function Thumbs({ images }: { images: ImageInfo[] }) {
  const highlight = useHighlight();
  const extra = images.length - THUMBS;
  const shown = extra > 0 ? images.slice(0, THUMBS - 1) : images;
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {shown.map((img, i) => (
        <button
          key={i}
          type="button"
          title={`Show on the page: ${fileName(img.src)}`}
          onClick={() => highlight(img.selector)}
          className={cn('overflow-hidden rounded-md', focusRing)}
        >
          <Thumb src={img.src} className="aspect-square w-full" />
        </button>
      ))}
      {extra > 0 && (
        <span className="tnum grid aspect-square place-items-center rounded-md bg-hover text-[12px] font-medium text-body">+{extra + 1}</span>
      )}
    </div>
  );
}

function Thumb({ src, className }: { src: string; className: string }) {
  const [broken, setBroken] = React.useState(false);
  return (
    <span className={cn('grid place-items-center overflow-hidden rounded-md bg-hover', className)}>
      {src && !broken ? (
        <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-muted-soft">
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="9" cy="9" r="2" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      )}
    </span>
  );
}

function ImagesDetail({ images, noAlt }: { images: ImageInfo[]; noAlt: number }) {
  const [filter, setFilter] = React.useState<ImgFilter>(noAlt ? 'noalt' : 'all');
  const limit = getSettings().imageLargeKB;
  const tests: Record<ImgFilter, (i: ImageInfo) => boolean> = {
    noalt: (i) => !i.hasAltAttr,
    all: () => true,
    nodim: noDimensions,
    large: (i) => (i.transferSize ?? 0) > limit * 1024,
  };
  const count = (f: ImgFilter) => images.filter(tests[f]).length;
  return (
    <div className="space-y-2">
      <Filters
        options={[
          ['noalt', 'Missing alt', count('noalt')],
          ['all', 'All', images.length],
          ['nodim', 'No dimensions', count('nodim')],
          ['large', `Over ${limit} KB`, count('large')],
        ]}
        value={filter}
        onChange={setFilter}
      />
      <MoreList key={filter} items={images.filter(tests[filter])} first={20} render={(img, i) => <ImageRow key={i} img={img} />} />
    </div>
  );
}

function ImageRow({ img }: { img: ImageInfo }) {
  const facts = [
    img.naturalWidth > 0 && `${img.naturalWidth}×${img.naturalHeight}`,
    !!img.transferSize && kb(img.transferSize),
    img.format,
    img.loading === 'lazy' && 'lazy',
    noDimensions(img) && 'no width or height',
  ].filter(Boolean);
  return (
    <div className="flex items-center gap-2.5 p-2">
      <Thumb src={img.src} className="h-11 w-11 shrink-0" />
      <div className="min-w-0 flex-1">
        <a
          href={img.src || undefined}
          target="_blank"
          rel="noopener noreferrer"
          title={img.src}
          className={cn('block truncate rounded text-[12.5px] font-medium text-fg hover:underline', focusRing)}
        >
          {fileName(img.src)}
        </a>
        <div className="tnum truncate text-[11px] text-muted">{facts.join(', ')}</div>
        {img.alt && <div className="break-words text-[11.5px] leading-snug text-body">“{img.alt}”</div>}
      </div>
      {!img.hasAltAttr ? (
        <Say tone="warn" className="shrink-0">
          No alt
        </Say>
      ) : (
        !img.alt && <span className="shrink-0 text-[11.5px] text-muted">Empty alt</span>
      )}
      <span className="flex shrink-0">
        {img.src && <CopyButton value={img.src} title="Copy image URL" />}
        <LocateButton selector={img.selector} />
      </span>
    </div>
  );
}

// ── Links ───────────────────────────────────────────────────────────────────
type LinkFilter = 'all' | 'broken' | 'redirect' | 'internal' | 'external' | 'nofollow';

export function LinksSection({ report, tabId, ...s }: Props & { tabId: number }) {
  const { links } = report;
  if (!links.total) return <Section id="links" label="Links" count={0} value={<Muted>None on this page</Muted>} {...s} />;
  return (
    <Section
      id="links"
      label="Links"
      count={links.total}
      value={
        // The plain counts give way first, so the warning is never cut off.
        <>
          <Say tone="none" className="truncate">
            {[links.internal && `${num(links.internal)} internal`, links.external && `${num(links.external)} external`].filter(Boolean).join(', ')}
            {links.nofollow > 0 && ','}
          </Say>
          {links.nofollow > 0 && (
            <Say tone="warn" className="-ml-0.5 shrink-0">
              {num(links.nofollow)} nofollow
            </Say>
          )}
        </>
      }
      {...s}
    >
      <LinksDetail key={report.collectedAt} report={report} tabId={tabId} />
    </Section>
  );
}

const PROBE: Record<ProbeState, Tone> = { ok: 'good', redirect: 'warn', broken: 'bad', unknown: 'none', checking: 'none' };

function LinksDetail({ report, tabId }: { report: PageReport; tabId: number }) {
  const { links } = report;
  const [filter, setFilter] = React.useState<LinkFilter>('all');
  const [results, setResults] = React.useState<Record<string, LinkResult>>({});
  const [checking, setChecking] = React.useState(false);
  const [total, setTotal] = React.useState(0);

  // Receive streamed results from the background worker.
  React.useEffect(
    () =>
      onLinkEvents(tabId, (ev) => {
        if (ev.kind === 'result') setResults((r) => ({ ...r, [ev.result.url]: ev.result }));
        else setChecking(false);
      }),
    [tabId],
  );

  const all = Object.values(results);
  const done = all.length;
  const state = (s: ProbeState) => all.filter((r) => r.state === s).length;

  const start = async () => {
    setResults({});
    setChecking(true);
    const urls = links.all.map((l) => l.href).filter((h) => /^https?:/i.test(h));
    setTotal(await startLinkCheck(tabId, urls));
  };

  const tests: Record<LinkFilter, (l: LinkInfo) => boolean> = {
    all: () => true,
    broken: (l) => results[l.href]?.state === 'broken',
    redirect: (l) => results[l.href]?.state === 'redirect',
    internal: (l) => l.isInternal,
    external: (l) => !l.isInternal,
    nofollow: (l) => l.isNofollow,
  };
  const shown = links.all.filter(tests[filter]);
  const options: [LinkFilter, string, number][] = [
    ['all', 'All', links.total],
    ...(done
      ? ([
          ['broken', 'Broken', links.all.filter(tests.broken).length],
          ['redirect', 'Redirected', links.all.filter(tests.redirect).length],
        ] as [LinkFilter, string, number][])
      : []),
    ['internal', 'Internal', links.internal],
    ['external', 'External', links.external],
    ['nofollow', 'Nofollow', links.nofollow],
  ];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={start}
          disabled={checking}
          className={cn(
            'tnum shrink-0 rounded-md bg-ink px-2.5 py-1.5 text-[12px] font-semibold text-on-ink hover:bg-ink-pressed disabled:opacity-60',
            focusRing,
          )}
        >
          {checking ? `Checking ${done}/${total || '…'}` : done ? 'Re-check links' : 'Check for broken links'}
        </button>
        {done > 0 && !checking && (
          <span className="tnum text-[11.5px] leading-snug text-muted">
            {done} checked, <span className={cn(state('broken') > 0 && 'font-medium text-error')}>{state('broken')} broken</span>,{' '}
            {state('redirect')} redirected
            {state('unknown') > 0 && `, ${state('unknown')} unclear`}
          </span>
        )}
      </div>
      <Filters options={options} value={filter} onChange={setFilter} />
      {shown.length > 0 && (
        <MoreList
          key={filter}
          items={shown}
          first={20}
          render={(l, i) => <LinkRow key={i} link={l} page={report.finalUrl} result={results[l.href]} />}
        />
      )}
    </div>
  );
}

function LinkRow({ link, page, result }: { link: LinkInfo; page: string; result?: LinkResult }) {
  const rel = [link.isNofollow && 'nofollow', link.isSponsored && 'sponsored', link.isUgc && 'ugc'].filter(Boolean).join(', ');
  return (
    <div className="flex items-center gap-2 px-2.5 py-2">
      {result && <Pill tone={PROBE[result.state]}>{result.status ?? '—'}</Pill>}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-medium text-fg">
          {link.text || <span className="text-warning">No link text</span>}
        </div>
        <a
          href={/^https?:/i.test(link.href) ? link.href : undefined}
          target="_blank"
          rel="noopener noreferrer"
          title={link.href}
          className={cn('block truncate rounded text-[11px] text-muted hover:underline', focusRing)}
        >
          {link.isInternal ? pathOf(link.href, page) : link.href}
        </a>
      </div>
      {rel && (
        <Say tone="warn" className="shrink-0">
          {rel}
        </Say>
      )}
      <LocateButton selector={link.selector} />
    </div>
  );
}

// ── Schema ──────────────────────────────────────────────────────────────────
export function SchemaSection({ report, ...s }: Props) {
  const { schema } = report;
  const views = React.useMemo(() => schema.filter((x) => x.valid).flatMap((x) => schemaViews(x.raw)), [schema]);
  const invalid = schema.filter((x) => !x.valid);
  if (!schema.length) return <Section id="schema" label="Schema" value={<Muted>No JSON-LD</Muted>} {...s} />;
  return (
    <Section
      id="schema"
      label="Schema"
      value={
        <span className="truncate">
          {invalid.length > 0 && <Say tone="bad">{invalid.length} invalid{views.length ? ', ' : ''}</Say>}
          <Say tone="none">{[...new Set(views.map((v) => v.type))].join(', ')}</Say>
        </span>
      }
      {...s}
    >
      <div className="space-y-2">
        {invalid.map((x, i) => (
          <InvalidSchema key={`bad-${i}`} item={x} />
        ))}
        {views.map((v, i) => (
          <SchemaCard key={i} view={v} />
        ))}
      </div>
    </Section>
  );
}

const SCHEMA_ROWS = 12;

function SchemaCard({ view }: { view: SchemaView }) {
  const [json, setJson] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const rows = all || view.rows.length <= SCHEMA_ROWS + 2 ? view.rows : view.rows.slice(0, SCHEMA_ROWS);
  const text = React.useMemo(() => JSON.stringify(view.raw, null, 2), [view.raw]);
  return (
    <div className="rounded-lg border border-hairline bg-card px-3 py-2">
      <div className="flex items-center gap-1.5">
        <span className="min-w-0 truncate text-[12.5px] font-semibold text-fg">{view.type}</span>
        <Say tone="good" className="shrink-0">
          Valid JSON
        </Say>
        <span className="flex-1" />
        <TextButton onClick={() => setJson(!json)} className="shrink-0 text-[11.5px]">
          {json ? 'Hide JSON' : 'View JSON'}
        </TextButton>
        {json && <CopyButton value={text} title="Copy JSON" />}
      </div>
      {json ? (
        <pre className="mt-1.5 max-h-72 overflow-auto rounded-md bg-canvas p-2 font-mono text-[10.5px] leading-relaxed text-body">{text}</pre>
      ) : view.trail ? (
        <div className="mt-1 text-[12px] leading-snug text-fg">
          {view.trail.map((t, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span className="text-muted-soft"> › </span>}
              {t}
            </React.Fragment>
          ))}
        </div>
      ) : (
        <dl className="mt-1">
          {rows.map((r) => (
            <Prop key={r.key} k={r.key} v={r.value} />
          ))}
          {rows.length < view.rows.length && (
            <TextButton onClick={() => setAll(true)} className="mt-1 text-[11.5px]">
              Show {view.rows.length - rows.length} more
            </TextButton>
          )}
        </dl>
      )}
    </div>
  );
}

function InvalidSchema({ item }: { item: SchemaItem }) {
  return (
    <div className="rounded-lg border border-hairline bg-card px-3 py-2">
      <Say tone="bad">Invalid JSON, so Google ignores it</Say>
      {item.error && <p className="mt-0.5 break-words text-[12px] leading-snug text-body">{item.error}</p>}
      <pre className="mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md bg-canvas p-2 font-mono text-[10.5px] leading-relaxed text-body">
        {String(item.raw)}
      </pre>
    </div>
  );
}

function Prop({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-2 py-[3px] text-[12px] leading-snug">
      <dt className="w-[108px] shrink-0 break-words text-muted">{k}</dt>
      <dd title={v} className="line-clamp-4 min-w-0 flex-1 break-words text-fg">
        {v}
      </dd>
    </div>
  );
}

// ── Social ──────────────────────────────────────────────────────────────────
export function SocialSection({ report, ...s }: Props) {
  const { openGraph: og, twitter: tw } = report.social;
  const kinds = [Object.keys(og).length && 'Open Graph', Object.keys(tw).length && 'Twitter'].filter(Boolean);
  if (!kinds.length) return <Section id="social" label="Social" value={<Muted>No tags</Muted>} {...s} />;
  const image = absolute(og['og:image'] || tw['twitter:image'], report.finalUrl);
  return (
    <Section
      id="social"
      label="Social"
      value={
        <>
          <Say tone="none" className="truncate">
            {kinds.join(', ')}
          </Say>
          {image ? (
            <Thumb key={image} src={image} className="h-[22px] w-10 shrink-0" />
          ) : (
            <Say tone="warn" className="shrink-0">
              no image
            </Say>
          )}
        </>
      }
      {...s}
    >
      <div className="space-y-2">
        <div className="overflow-hidden rounded-lg border border-hairline bg-card">
          {image && <Thumb key={image} src={image} className="aspect-[1.91] w-full rounded-none" />}
          <div className="px-3 py-2">
            <div className="text-[11px] text-muted">{hostOf(report.finalUrl)}</div>
            <div className="break-words text-[13px] font-semibold text-fg">
              {og['og:title'] || tw['twitter:title'] || report.meta.title}
            </div>
            <div className="mt-0.5 line-clamp-3 text-[12px] leading-snug text-body">
              {og['og:description'] || tw['twitter:description'] || report.meta.description}
            </div>
          </div>
        </div>
        <dl className={cn(listClass, 'px-3 py-1')}>
          {Object.entries({ ...og, ...tw }).map(([k, v]) => (
            <Prop key={k} k={k} v={v || 'Empty'} />
          ))}
        </dl>
      </div>
    </Section>
  );
}

// ── Languages ───────────────────────────────────────────────────────────────
export function LanguagesSection({ report, ...s }: Props) {
  const { hreflang, lang } = report.meta;
  if (!hreflang.length) {
    return <Section id="languages" label="Languages" value={<Muted>{lang ? `${lang}, no hreflang` : 'No hreflang'}</Muted>} {...s} />;
  }
  const here = (href: string) => compareUrls(report.http.finalUrl, href) === 'same';
  const self = hreflang.some((h) => here(h.href));
  return (
    <Section
      id="languages"
      label="Languages"
      value={
        <span className="truncate">
          <Say tone="none">{hreflang.map((h) => h.lang).join(', ')}</Say>
          {!self && <Say tone="warn">, not this page</Say>}
        </span>
      }
      {...s}
    >
      <div className="space-y-2">
        {!self && (
          <p className="px-1 text-[12px] leading-snug text-warning">
            None of these points to this page. Google expects each version to list itself.
          </p>
        )}
        <MoreList
          items={hreflang}
          first={12}
          render={(h, i) => (
            <div key={i} className="flex min-h-9 items-center gap-2 px-2.5 text-[12px]">
              <span className="min-w-7 shrink-0 font-semibold text-fg">{h.lang}</span>
              <span title={h.href} className="min-w-0 flex-1 truncate text-body">
                {pathOf(h.href, report.http.finalUrl)}
              </span>
              {here(h.href) && <span className="shrink-0 text-[11.5px] text-muted">This page</span>}
              <CopyButton value={h.href} title="Copy URL" />
            </div>
          )}
        />
        {lang && <p className="px-1 text-[12px] text-muted">The page itself says its language is {lang}.</p>}
      </div>
    </Section>
  );
}

// ── With JavaScript ─────────────────────────────────────────────────────────
export function JavaScriptSection({ audit, loading, ...s }: OpenState & { audit: AuditResult | null; loading: boolean }) {
  const label = 'With JavaScript';
  if (!audit?.source.ok) {
    return <Section id="javascript" label={label} value={<Muted>{loading ? 'Comparing…' : 'Couldn’t read the source HTML'}</Muted>} {...s} />;
  }
  const sum = summarizeDiff(audit.diffs);
  return (
    <Section
      id="javascript"
      label={label}
      value={sum.matters ? <Say tone="warn">{sum.text}</Say> : <Muted>{sum.text}</Muted>}
      {...s}
    >
      <div className={listClass}>
        <div className={cn(DIFF_GRID, 'py-1.5 text-[11px] text-muted')}>
          <span />
          <span>Source HTML</span>
          <span>On the page</span>
        </div>
        {audit.diffs.map((d) => (
          <DiffLine key={d.field} row={d} />
        ))}
      </div>
    </Section>
  );
}

const DIFF_GRID = 'grid grid-cols-[84px_1fr_1fr] gap-2 px-2.5';

function DiffLine({ row }: { row: DiffRow }) {
  if (row.status === 'same') {
    return (
      <div className="flex min-h-8 items-center gap-2 px-2.5 text-[12px]">
        <span className="w-[84px] shrink-0 text-muted">{row.field}</span>
        <span title={row.source} className={cn('min-w-0 flex-1 truncate', row.source === '—' ? 'text-muted' : 'text-fg')}>
          {row.source === '—' ? 'Not set' : row.source}
        </span>
        <span className="shrink-0 text-muted">Same</span>
      </div>
    );
  }
  const cell = (v: string, strong: boolean) =>
    v === '—' ? (
      <Say tone="warn">Missing</Say>
    ) : (
      <span className="group/cell flex min-w-0 items-start gap-0.5">
        <span className={cn('min-w-0 break-words text-fg', strong && 'font-medium')}>{v}</span>
        {!/^\d+$/.test(v) && (
          <span className="-my-0.5 opacity-0 transition-opacity duration-100 focus-within:opacity-100 group-hover/cell:opacity-100">
            <CopyButton value={v} />
          </span>
        )}
      </span>
    );
  return (
    <div className={cn(DIFF_GRID, 'min-h-8 items-start py-1.5 text-[12px] leading-snug')}>
      <span className="text-muted">{row.field}</span>
      {cell(row.source, false)}
      {cell(row.rendered, true)}
    </div>
  );
}

// ── shared ──────────────────────────────────────────────────────────────────
function Filters<T extends string>({
  options,
  value,
  onChange,
}: {
  options: [T, string, number][];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {options
        // An empty filter is only noise, unless it is the one in use.
        .filter(([id, , n]) => n > 0 || id === value || id === 'broken')
        .map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={cn(
              'tnum rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors duration-100',
              focusRing,
              value === id ? 'border-ink bg-ink text-on-ink' : 'border-hairline bg-card text-body hover:bg-hover',
            )}
          >
            {label} {num(n)}
          </button>
        ))}
    </div>
  );
}

function kb(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function fileName(src: string): string {
  if (!src) return 'No address';
  if (src.startsWith('data:')) return 'Inline image';
  try {
    const u = new URL(src);
    return decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? u.host);
  } catch {
    return src;
  }
}

function absolute(src: string | undefined, base: string): string | null {
  try {
    return src ? new URL(src, base).href : null;
  } catch {
    return null;
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
