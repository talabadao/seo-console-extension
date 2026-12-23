import React from 'react';
import type { HeadingNode, MetricValue, PageReport, VitalName } from '@/lib/types';
import type { AuditResult } from '@/lib/audit/types';
import { robotsDirectives } from '@/lib/audit/directives';
import { getSettings } from '@/lib/settings';
import { compareUrls, shortUrl } from '@/lib/url';
import { VITAL_META, VITAL_THRESHOLDS, formatVital } from '@/lib/vitals';
import type { SitemapState } from '../sitemaps';
import { RobotsSection, SitemapSection } from './Crawl';
import { IndexPill } from './IndexPill';
import { ImagesSection, JavaScriptSection, LanguagesSection, LinksSection, SchemaSection, SocialSection } from './Panels';
import type { OpenState } from './Section';
import { cardClass, cn, CopyButton, LocateButton, Pill, Say, StatusPill, TextButton, type Tone } from './ui';

export type AuditState = { for: number; data: AuditResult | null; loading: boolean };

export default function Summary({
  report,
  tabId,
  audit,
  sitemaps,
  ...sections
}: OpenState & { report: PageReport; tabId: number; audit: AuditState | null; sitemaps: SitemapState }) {
  const data = audit?.data ?? null;
  const loading = !audit || audit.loading;
  return (
    <div className="space-y-3">
      <Overview report={report} tabId={tabId} />
      <Speed report={report} />
      <Headings report={report} {...sections} />
      <section className={cardClass}>
        <RobotsSection robots={data?.robots ?? null} loading={loading} {...sections} />
        <SitemapSection report={report} sitemaps={sitemaps} failed={!loading && !data} {...sections} />
      </section>
      <section className={cardClass}>
        <ImagesSection report={report} {...sections} />
      </section>
      <section className={cardClass}>
        <LinksSection report={report} tabId={tabId} {...sections} />
        <SchemaSection report={report} {...sections} />
        <SocialSection report={report} {...sections} />
        <LanguagesSection report={report} {...sections} />
        <JavaScriptSection audit={data} loading={loading} {...sections} />
      </section>
    </div>
  );
}

// ── Response, title, description, robots, canonical ─────────────────────────
function Overview({ report, tabId }: { report: PageReport; tabId: number }) {
  const { http, meta } = report;
  const s = getSettings();
  const robots = robotsDirectives(meta.robots, http.xRobotsTag);
  const canonical = canonicalVerdict(report);
  const basics = missingBasics(report);
  // Newest first: this page, then what led here.
  const hops = [...http.redirects].reverse();

  return (
    <section className={cardClass}>
      <div className="space-y-1.5 px-3 py-2.5">
        <Hop status={http.status} url={http.finalUrl} main>
          <IndexPill tabId={tabId} url={http.finalUrl} noindex={!robots.index} canonicalElsewhere={canonical.elsewhere} />
        </Hop>
        {hops.map((h, i) => (
          <Hop key={i} status={h.status} url={h.url}>
            <span className="shrink-0 text-[11.5px] text-muted">
              {hops.length === 1 ? 'redirects here' : i === hops.length - 1 ? 'starts here' : 'then here'}
            </span>
          </Hop>
        ))}
        {!hops.length && http.redirectCount > 0 && (
          <Say tone="warn" className="block">
            Redirected {http.redirectCount === 1 ? 'once' : `${http.redirectCount} times`} to get here.{' '}
            {http.traceStart ? 'Reading each step…' : 'Reload to see each step.'}
          </Say>
        )}
      </div>

      <Block
        label="Title"
        verdict={<Length n={meta.titleLength} px={meta.titlePixelWidth} min={s.titleMinPx} max={s.titleMaxPx} missing="bad" />}
        value={meta.title}
        className="text-[14px] font-semibold text-fg"
      />
      <Block
        label="Description"
        verdict={<Length n={meta.descriptionLength} px={meta.descriptionPixelWidth} min={s.descMinPx} max={s.descMaxPx} missing="warn" />}
        value={meta.description}
        className="text-[12.5px] text-body"
      />

      <div className="border-t border-hairline-soft px-3 py-2.5">
        <div className="flex min-h-5 items-center gap-1.5">
          <span className="text-[11.5px] text-muted">Meta robots</span>
          <span className="min-w-0 flex-1 truncate text-right text-[12px] text-muted">
            {robots.fromHeader.length > 0 ? 'from HTTP header' : !robots.declared ? 'Not set' : inlineExtras(robots.extras)}
          </span>
          <Pill tone={robots.index ? 'good' : 'bad'}>{robots.index ? 'index' : 'noindex'}</Pill>
          <Pill tone={robots.follow ? 'good' : 'warn'}>{robots.follow ? 'follow' : 'nofollow'}</Pill>
          {meta.robots && <CopyButton value={meta.robots} title="Copy meta robots" />}
        </div>
        {(robots.extras.length > 1 || robots.fromHeader.length > 0) && robots.extras.length > 0 && (
          <p className="mt-1 break-words text-[11.5px] leading-snug text-muted">{robots.extras.join(', ')}</p>
        )}
      </div>

      <Block
        label="Canonical"
        verdict={<Say tone={canonical.tone}>{canonical.text}</Say>}
        value={meta.canonical}
        className="break-all text-[12.5px] text-fg"
      />

      {basics.length > 0 && (
        <div className="flex gap-3 border-t border-hairline-soft px-3 py-2.5">
          <span className="shrink-0 text-[11.5px] leading-[18px] text-muted">Also check</span>
          <Say tone="warn" className="flex-1 text-right">
            {basics.join(', ')}
          </Say>
        </div>
      )}
    </section>
  );
}

function Hop({ status, url, main, children }: { status: number | null; url: string; main?: boolean; children: React.ReactNode }) {
  return (
    <div className="group/hop flex min-h-5 items-center gap-1.5">
      <StatusPill status={status} />
      <span className="relative flex min-w-0 flex-1 items-center">
        <span title={url} className={cn('min-w-0 truncate text-[12px]', main ? 'font-medium text-fg' : 'text-muted')}>
          {main ? shortUrl(url) : url}
        </span>
        {/* Laid over the end of the address, so hiding it leaves no gap. */}
        <span className="absolute right-0 rounded-md bg-card opacity-0 transition-opacity duration-100 focus-within:opacity-100 group-hover/hop:opacity-100">
          <CopyButton value={url} title="Copy URL" />
        </span>
      </span>
      {children}
    </div>
  );
}

function Block({ label, verdict, value, className }: { label: string; verdict: React.ReactNode; value: string | null; className: string }) {
  return (
    <div className="border-t border-hairline-soft px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] text-muted">{label}</span>
        {verdict}
      </div>
      {value && (
        <div className="mt-1 flex items-start gap-1">
          <p className={cn('min-w-0 flex-1 break-words leading-snug', className)}>{value}</p>
          <CopyButton value={value} title={`Copy ${label.toLowerCase()}`} />
        </div>
      )}
    </div>
  );
}

/** Judged by pixel width, as Google cuts it, but told in characters. */
function Length({ n, px, min, max, missing }: { n: number; px: number; min: number; max: number; missing: Tone }) {
  if (!n) return <Say tone={missing}>Missing</Say>;
  const note = px > max ? ', too long' : px < min ? ', short' : '';
  return (
    <Say tone={note ? 'warn' : 'good'}>
      {n} characters{note}
    </Say>
  );
}

const inlineExtras = (extras: string[]) => (extras.length === 1 ? extras[0] : '');

function canonicalVerdict({ meta, http }: PageReport): { text: string; tone: Tone; elsewhere: boolean } {
  if (!meta.canonical) return { text: 'Missing', tone: 'warn', elsewhere: false };
  switch (compareUrls(http.finalUrl, meta.canonical)) {
    case 'same':
      return { text: 'This page', tone: 'good', elsewhere: false };
    case 'params':
      return { text: meta.canonical.includes('?') ? 'This page, other parameters' : 'This page without parameters', tone: 'none', elsewhere: true };
    case 'variant':
      return { text: 'Another version of this URL', tone: 'warn', elsewhere: true };
    default:
      return { text: 'Points to another page', tone: 'warn', elsewhere: true };
  }
}

/** Page basics are only worth a line when something is wrong with them. */
function missingBasics({ meta, http }: PageReport): string[] {
  const type = http.contentType?.split(';')[0]?.trim().toLowerCase();
  return [
    !meta.viewport && 'no viewport tag',
    !meta.lang && 'no page language',
    !meta.doctype && 'no doctype',
    meta.titleTagCount > 1 && `${meta.titleTagCount} title tags`,
    meta.descriptionCount > 1 && `${meta.descriptionCount} descriptions`,
    type && !/html/.test(type) && `served as ${type}`,
  ]
    .filter((x): x is string => !!x)
    .map((x, i) => (i ? x : x[0]!.toUpperCase() + x.slice(1)));
}

// ── Core Web Vitals ─────────────────────────────────────────────────────────
const VITALS: VitalName[] = ['lcp', 'inp', 'cls', 'fcp', 'ttfb'];
const RATING: Record<MetricValue['rating'], Tone> = { good: 'good', 'needs-improvement': 'warn', poor: 'bad', none: 'none' };

function Speed({ report }: { report: PageReport }) {
  const v = report.vitals;
  return (
    <section className={cn(cardClass, 'px-3 py-2.5')}>
      <div className="flex items-baseline gap-1.5">
        <h3 className="text-[13px] font-semibold text-fg">Speed</h3>
        <span className="text-[11px] text-muted">this load</span>
      </div>
      <div className="mt-1.5 grid grid-cols-5 gap-1.5">
        {VITALS.map((name) => (
          <div key={name} title={vitalHint(name, v[name])}>
            <Pill wide tone={RATING[v[name].rating]}>
              {formatVital(name, v[name])}
            </Pill>
            <div className="mt-1 text-center text-[11px] text-muted">{VITAL_META[name].label}</div>
          </div>
        ))}
      </div>
      {VITALS.every((n) => v[n].value == null) && (
        <p className="mt-1.5 text-[11.5px] text-muted">Nothing measured yet. Reload the page to measure it.</p>
      )}
    </section>
  );
}

function vitalHint(name: VitalName, m: MetricValue): string {
  if (name === 'inp' && m.value == null) return 'INP is measured once you click or type on the page';
  const [good, ok] = VITAL_THRESHOLDS[name];
  const show = (value: number) => formatVital(name, { value, rating: 'good' });
  return `Good up to ${show(good)}, poor above ${show(ok)}`;
}

// ── Headings ────────────────────────────────────────────────────────────────
const HEADINGS_SHOWN = 12;

function Headings({ report, open, onToggle }: OpenState & { report: PageReport }) {
  const { headings, wordCount } = report;
  const h1 = headings.filter((h) => h.level === 1).length;
  // A short outline shows whole; cutting off two or three rows would not help.
  const long = headings.length > HEADINGS_SHOWN + 4;
  const all = !long || open.has('headings');
  return (
    <section className={cn(cardClass, 'px-3 py-2.5')}>
      <div className="flex items-center gap-1.5">
        <h3 className="text-[13px] font-semibold text-fg">Headings</h3>
        <span className="tnum text-[12px] text-muted">{headings.length}</span>
        {h1 !== 1 && <Say tone="warn">{h1 ? `${h1} H1s` : 'No H1'}</Say>}
        <span className="tnum ml-auto text-[11.5px] text-muted">{wordCount.toLocaleString('en-US')} words</span>
      </div>
      {headings.length > 0 && (
        <ul className="mt-1.5">
          {(all ? headings : headings.slice(0, HEADINGS_SHOWN)).map((h, i) => (
            <HeadingRow key={i} h={h} />
          ))}
        </ul>
      )}
      {long && (
        <TextButton onClick={() => onToggle('headings')} className="mt-1.5">
          {all ? 'Show less' : `Show ${headings.length - HEADINGS_SHOWN} more`}
        </TextButton>
      )}
    </section>
  );
}

function HeadingRow({ h }: { h: HeadingNode }) {
  return (
    <li className="group/h flex min-h-6 items-start gap-2 py-[3px]" style={{ paddingLeft: (h.level - 1) * 16 }}>
      <span
        className={cn(
          'grid h-[18px] w-6 shrink-0 place-items-center rounded font-mono text-[10px] font-medium',
          h.level === 1 ? 'bg-ink text-on-ink' : 'bg-hover text-muted',
        )}
      >
        H{h.level}
      </span>
      <span
        className={cn(
          'min-w-0 flex-1 break-words text-[12.5px] leading-[18px]',
          h.level === 1 ? 'font-semibold text-fg' : h.level === 2 ? 'font-medium text-fg' : 'text-body',
        )}
      >
        {h.text || <span className="text-warning">Empty heading</span>}
      </span>
      <span className="-my-0.5 opacity-0 transition-opacity duration-100 focus-within:opacity-100 group-hover/h:opacity-100">
        <LocateButton selector={h.selector} />
      </span>
    </li>
  );
}
