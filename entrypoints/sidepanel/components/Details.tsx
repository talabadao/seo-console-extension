import React from 'react';
import type { PageReport } from '@/lib/types';
import type { AuditResult } from '@/lib/audit/types';
import Audit from './Audit';
import { HeadingsPanel, ImagesPanel, LinksPanel, SchemaPanel, SocialPanel } from './Panels';
import { cn, focusRing } from './ui';

export type DetailId = 'audit' | 'headings' | 'links' | 'images' | 'schema' | 'social';
export type AuditState = { for: number; data: AuditResult | null; loading: boolean };

export interface DetailsProps {
  report: PageReport;
  tabId: number;
  /** Audit for this page, or null until its section has been opened. */
  audit: AuditState | null;
  open: ReadonlySet<DetailId>;
  onToggle: (id: DetailId) => void;
}

type Hint = { text: string; tone?: 'warning' | 'error' | 'success' };

/** The page's parts as rows that open in place: the headline shows without opening. */
export function Details({ report, tabId, audit, open, onToggle }: DetailsProps) {
  const rows: { id: DetailId; label: string; count?: number; hint: Hint; body: React.ReactNode }[] = [
    {
      id: 'audit',
      label: 'Audit',
      hint: auditHint(audit),
      body: <Audit audit={audit?.data ?? null} loading={!audit || audit.loading} />,
    },
    {
      id: 'headings',
      label: 'Headings',
      count: report.headings.length,
      hint: headingHint(report),
      body: <HeadingsPanel report={report} />,
    },
    {
      id: 'links',
      label: 'Links',
      count: report.links.total,
      hint: { text: `${report.links.internal} internal · ${report.links.external} external` },
      body: <LinksPanel report={report} tabId={tabId} />,
    },
    {
      id: 'images',
      label: 'Images',
      count: report.images.length,
      hint: imageHint(report),
      body: <ImagesPanel report={report} />,
    },
    {
      id: 'schema',
      label: 'Schema',
      count: report.schema.length,
      hint: schemaHint(report),
      body: <SchemaPanel report={report} />,
    },
    { id: 'social', label: 'Social', hint: socialHint(report), body: <SocialPanel report={report} /> },
  ];

  return (
    <section className="rounded-xl border border-hairline bg-card shadow-[var(--brand-elevation-rest)]">
      {rows.map((r) => (
        <Detail key={r.id} {...r} open={open.has(r.id)} onToggle={() => onToggle(r.id)} />
      ))}
    </section>
  );
}

function Detail({
  id,
  label,
  count,
  hint,
  body,
  open,
  onToggle,
}: {
  id: DetailId;
  label: string;
  count?: number;
  hint: Hint;
  body: React.ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  // Stays mounted after the first open, so link-check results survive closing.
  const [mounted, setMounted] = React.useState(open);
  if (open && !mounted) setMounted(true);

  const toggle = () => {
    // Closing from deep inside a long list: keep the row where the reader is.
    const row = ref.current;
    const scroller = row?.closest('main');
    if (open && row && scroller && row.getBoundingClientRect().top < scroller.getBoundingClientRect().top) {
      row.scrollIntoView({ block: 'start' });
    }
    onToggle();
  };

  return (
    <div ref={ref} className="group/detail border-b border-hairline-soft last:border-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`detail-${id}`}
        onClick={toggle}
        className={cn(
          // -top-3 cancels the scroller's padding, so it sticks flush to the tab bar.
          'sticky -top-3 z-10 flex min-h-10 w-full items-center gap-2 bg-card px-3 text-left transition-colors duration-100 hover:bg-hover group-first/detail:rounded-t-xl',
          open ? 'border-b border-hairline-soft' : 'group-last/detail:rounded-b-xl',
          focusRing,
        )}
      >
        <span className="text-[13px] font-medium text-fg">{label}</span>
        {count != null && <span className="tnum text-[12px] text-muted">{count}</span>}
        <span
          className={cn(
            'tnum min-w-0 flex-1 truncate text-right text-[11.5px]',
            hint.tone === 'warning' ? 'text-warning' : hint.tone === 'error' ? 'text-error' : hint.tone === 'success' ? 'text-success' : 'text-muted',
          )}
        >
          {hint.text}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={cn('shrink-0 text-muted-soft transition-transform duration-200', open && 'rotate-180')}
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div id={`detail-${id}`} className={cn('ui-expand', open && 'is-open')}>
        <div>{mounted && <div className="bg-canvas p-3 group-last/detail:rounded-b-xl">{body}</div>}</div>
      </div>
    </div>
  );
}

function auditHint(audit: AuditState | null): Hint {
  if (!audit) return { text: 'Indexability, robots.txt, source' };
  if (!audit.data) return { text: 'Checking…' };
  const { indexable } = audit.data.indexability;
  return { text: indexable ? 'Indexable' : 'Not indexable', tone: indexable ? 'success' : 'error' };
}

function headingHint({ headings }: PageReport): Hint {
  const h1 = headings.filter((h) => h.level === 1).length;
  if (h1 === 1) return { text: '1 H1' };
  return { text: h1 ? `${h1} H1s` : 'No H1', tone: 'warning' };
}

function imageHint({ images }: PageReport): Hint {
  if (!images.length) return { text: '' };
  const noAlt = images.filter((i) => !i.hasAltAttr).length;
  return noAlt ? { text: `${noAlt} missing alt`, tone: 'warning' } : { text: 'All have alt' };
}

function schemaHint({ schema }: PageReport): Hint {
  if (!schema.length) return { text: 'No JSON-LD' };
  const invalid = schema.filter((s) => !s.valid).length;
  if (invalid) return { text: `${invalid} invalid`, tone: 'error' };
  return { text: [...new Set(schema.map((s) => s.type))].join(', ') };
}

function socialHint({ social }: PageReport): Hint {
  const parts = [
    Object.keys(social.openGraph).length && 'Open Graph',
    Object.keys(social.twitter).length && 'Twitter',
  ].filter(Boolean);
  return { text: parts.length ? parts.join(' · ') : 'No tags' };
}
