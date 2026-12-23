import React from 'react';
import type { PageReport } from '@/lib/types';
import type { GoogleTag, GoogleTagType } from '@/lib/gtags/types';
import { TAG_META } from '@/lib/gtags/types';
import { Badge, CopyButton, Empty, SectionTitle, cn } from './ui';

// Categorical identity colour per Google tag family (data encoding, not chrome).
const TYPE_COLOR: Record<GoogleTagType, { fg: string; bg: string }> = {
  gtm: { fg: '#4f46e5', bg: 'rgba(79,70,229,0.12)' },
  ga4: { fg: '#1a73e8', bg: 'rgba(26,115,232,0.12)' },
  ua: { fg: '#6b7280', bg: 'rgba(107,114,128,0.14)' },
  ads: { fg: '#16803c', bg: 'rgba(22,128,60,0.12)' },
  floodlight: { fg: '#00897b', bg: 'rgba(0,137,123,0.14)' },
};

const VIA_LABEL: Record<GoogleTag['via'], string> = {
  script: 'script tag',
  noscript: 'container',
  inline: 'inline config',
};

export function TagsPanel({ report }: { report: PageReport }) {
  const tags = report.gtags ?? [];

  if (!tags.length) {
    return (
      <Empty>
        No Google tags found on this page. SEO Console looks for Google Tag Manager, GA4, Google Ads, Floodlight and
        legacy Universal Analytics in the live page.
      </Empty>
    );
  }

  const hasUA = tags.some((t) => t.type === 'ua');
  const ga4Count = tags.filter((t) => t.type === 'ga4').length;
  const hasGtm = tags.some((t) => t.type === 'gtm');

  // Group by family, preserving the detector's order.
  const groups: { type: GoogleTagType; items: GoogleTag[] }[] = [];
  for (const t of tags) {
    const g = groups.find((x) => x.type === t.type);
    if (g) g.items.push(t);
    else groups.push({ type: t.type, items: [t] });
  }

  return (
    <div className="space-y-4">
      <p className="text-[12px] leading-snug text-muted">
        {tags.length} Google tag{tags.length === 1 ? '' : 's'} found on the live page — like Tag Assistant, read from
        script tags, inline config and the GTM container.
      </p>

      {hasUA && (
        <Callout tone="warning">
          Universal Analytics stopped processing data in July 2024. Migrate any UA property to GA4.
        </Callout>
      )}
      {hasGtm && ga4Count === 0 && (
        <Callout tone="info">
          A GTM container is present but no GA4 tag was detected on this page — GA4 may fire only on other routes, or via
          server-side tagging.
        </Callout>
      )}
      {ga4Count > 1 && (
        <Callout tone="info">{ga4Count} GA4 measurement IDs detected — confirm this is intentional (duplicate tagging inflates hits).</Callout>
      )}

      {groups.map(({ type, items }) => (
        <section key={type}>
          <SectionTitle right={<span className="text-[11px] font-medium text-muted-soft">{items.length}</span>}>
            {TAG_META[type].label}
          </SectionTitle>
          <ul className="space-y-1.5">
            {items.map((t) => (
              <TagRow key={`${t.type}:${t.id}`} tag={t} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TagRow({ tag }: { tag: GoogleTag }) {
  const c = TYPE_COLOR[tag.type];
  return (
    <li className="anim-fade flex items-center gap-2.5 rounded-lg border border-hairline bg-card px-2.5 py-2 transition-colors hover:bg-hover">
      <span
        className="flex h-8 w-11 shrink-0 items-center justify-center rounded-md text-[10px] font-bold tracking-tight"
        style={{ background: c.bg, color: c.fg }}
      >
        {TAG_META[tag.type].short}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-mono text-[12.5px] font-semibold text-fg">{tag.id}</span>
          <CopyButton value={tag.id} title="Copy tag ID" />
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className="text-[10.5px] text-muted-soft">{VIA_LABEL[tag.via]}</span>
          {tag.deprecated ? (
            <Badge tone="warning">Deprecated</Badge>
          ) : (
            <Badge tone="success">Detected</Badge>
          )}
        </div>
      </div>
    </li>
  );
}

function Callout({ tone, children }: { tone: 'warning' | 'info'; children: React.ReactNode }) {
  const tones = {
    warning: 'border-warning/30 bg-warning-soft text-warning',
    info: 'border-accent/25 bg-info-soft text-info',
  };
  return (
    <div className={cn('flex items-start gap-2 rounded-lg border px-2.5 py-2 text-[11.5px] leading-snug', tones[tone])}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-px shrink-0">
        <circle cx="12" cy="12" r="10" />
        <path d="M12 8v5M12 16h.01" />
      </svg>
      <span className="min-w-0">{children}</span>
    </div>
  );
}
