import React from 'react';
import type { GoogleTag, GoogleTagType, TagRef } from '@/lib/gtags/types';
import { TAG_LABEL } from '@/lib/gtags/types';
import { buildTagTree, type ContainerNode } from '@/lib/gtags/tree';
import type { TagState } from '../useTags';
import { cn, CopyButton, Empty, focusRing, SectionTitle, SeverityIcon } from './ui';
import { GoogleTagLogo } from './GoogleIcons';

const SHORT_LABEL: Record<GoogleTagType, string> = { ...TAG_LABEL, gtm: 'GTM', ga4: 'GA4', ua: 'UA' };

/** Rows shown before “Show more”; tags on this page always show. */
const MAX_ROWS = 10;

export function TagsPanel({ state, onRetry }: { state: TagState; onRetry: () => void }) {
  const { tags, parents, containers } = state;
  const tree = React.useMemo(() => buildTagTree({ tags, parents }, containers), [tags, parents, containers]);

  if (!tags.length) {
    return (
      <Empty>
        No Google tags on this page. Checked for Tag Manager, GA4, Google Ads, Floodlight and Universal Analytics. If the
        site loads tags after a consent choice, accept it and reload.
      </Empty>
    );
  }

  const settled = tree.containers.every((c) => c.result);
  const unreadable = tree.containers.filter((c) => c.result && !c.result.ok).length;
  const retired = tags.filter((t) => t.deprecated).length;

  return (
    <div className="space-y-4">
      {tree.repeated.map((r) => (
        <Note key={r.id}>
          <Mono>{r.id}</Mono> is set up more than once: {[...(r.direct ? ['in the page’s own code'] : []), ...r.containers.map((c) => `in ${c}`)].join(' and ')}. If both run, visits are counted twice.
        </Note>
      ))}
      {retired > 0 && (
        <Note>
          {retired} Universal Analytics tag{retired > 1 ? 's' : ''} still in place. UA stopped collecting data in July
          2024, so {retired > 1 ? 'they' : 'it'} can be removed.
        </Note>
      )}

      {tree.containers.map((c) => (
        <Container key={c.tag.id} node={c} onRetry={onRetry} />
      ))}

      {/* Held back until every container is read, so tags don't jump between groups. */}
      {settled && tree.unwrapped.length > 0 && (
        <section>
          {tree.containers.length > 0 && <SectionTitle>Not in a GTM container</SectionTitle>}
          <ul className="rounded-xl border border-hairline bg-card px-3 py-1.5 shadow-[var(--brand-elevation-rest)]">
            {tree.unwrapped.map((t) => (
              <TagRow key={t.id} tag={t} onPage={t} />
            ))}
          </ul>
          {unreadable > 0 && (
            <p className="mt-1.5 px-1 text-[11px] leading-snug text-muted">
              {unreadable} container{unreadable > 1 ? 's' : ''} couldn’t be read, so some of these may belong to{' '}
              {unreadable > 1 ? 'them' : 'it'}.
            </p>
          )}
        </section>
      )}

      <dl className="space-y-1 px-1 text-[11px] leading-snug text-muted">
        <Legend term="Hit sent">the page made a request to this tag.</Legend>
        <Legend term="Loaded">its script or code is on the page, no hit seen yet.</Legend>
        {tree.containers.length > 0 && (
          <Legend term="Not on this page">set up in the published container, but not seen here.</Legend>
        )}
      </dl>
    </div>
  );
}

function Container({ node, onRetry }: { node: ContainerNode; onRetry: () => void }) {
  const { tag, result, children } = node;
  const live = children.filter((c) => c.onPage).length;
  const [all, setAll] = React.useState(false);
  // Shared containers can hold dozens of tags for other sites.
  const limit = Math.max(live, MAX_ROWS);
  const shown = all || children.length <= limit + 2 ? children : children.slice(0, limit);
  return (
    <section className="rounded-xl border border-hairline bg-card shadow-[var(--brand-elevation-rest)]">
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <GoogleTagLogo type="gtm" size={22} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="truncate font-mono text-[13px] font-semibold text-fg">{tag.id}</span>
            <CopyButton value={tag.id} title="Copy container ID" />
          </div>
          <div className="tnum text-[11px] text-muted">
            {containerLine(node, live)}
          </div>
        </div>
        {result && !result.ok && (
          <button
            type="button"
            onClick={onRetry}
            className={cn('rounded-md border border-hairline px-2 py-1 text-[11.5px] font-medium text-fg transition-colors hover:bg-hover', focusRing)}
          >
            Retry
          </button>
        )}
      </div>
      {children.length > 0 && (
        <ul className="mb-2 ml-[22px] mr-3 border-l border-hairline pl-3">
          {shown.map((c) => (
            <TagRow key={c.id} tag={c} onPage={c.onPage} />
          ))}
          {shown.length < children.length && (
            <li>
              <button
                type="button"
                onClick={() => setAll(true)}
                className={cn('min-h-8 rounded-md py-1 text-left text-[12px] font-medium text-accent hover:underline', focusRing)}
              >
                Show {children.length - shown.length} more: {countByProduct(children.slice(shown.length))}
              </button>
            </li>
          )}
        </ul>
      )}
      {result?.ok && !result.parsed && (
        <p className="px-3 pb-2.5 text-[11px] leading-snug text-muted">
          This container has an unfamiliar format, so the list comes from a text search and may be incomplete.
        </p>
      )}
    </section>
  );
}

/** “9 Google Ads, 3 Floodlight”: what a cut-off list still holds. */
function countByProduct(tags: TagRef[]): string {
  const counts = new Map<string, number>();
  for (const t of tags) counts.set(SHORT_LABEL[t.type], (counts.get(SHORT_LABEL[t.type]) ?? 0) + 1);
  return [...counts].map(([label, n]) => `${n} ${label}`).join(', ');
}

function containerLine({ result, children }: ContainerNode, live: number): string {
  if (!result) return 'Reading container…';
  if (!result.ok) return `Couldn’t read this container (${result.error})`;
  if (!children.length) return result.total ? `No Google tags inside · ${result.total} other tags` : 'No Google tags inside';
  return `${children.length} Google tag${children.length > 1 ? 's' : ''} inside · ${live} on this page`;
}

function TagRow({ tag, onPage }: { tag: TagRef; onPage: GoogleTag | null }) {
  const status = statusOf(onPage);
  return (
    <li className="flex min-h-8 items-center gap-2" title={TAG_LABEL[tag.type]}>
      <GoogleTagLogo type={tag.type} />
      <span className={cn('truncate font-mono text-[12px]', onPage ? 'font-medium text-fg' : 'text-muted')}>{tag.id}</span>
      <CopyButton value={tag.id} title="Copy tag ID" />
      <span className="flex-1" />
      <span className={cn('flex shrink-0 items-center gap-1.5 text-[11px]', status.text)}>
        {status.dot && <span className={cn('h-1.5 w-1.5 rounded-full', status.dot)} />}
        {tag.type === 'ua' ? 'Retired' : status.label}
      </span>
    </li>
  );
}

function statusOf(t: GoogleTag | null): { label: string; text: string; dot?: string } {
  if (!t) return { label: 'Not on this page', text: 'text-muted' };
  if (t.deprecated) return { label: 'Retired', text: 'text-warning', dot: 'bg-warning' };
  if (t.via === 'hit') return { label: 'Hit sent', text: 'text-success', dot: 'bg-success' };
  return { label: 'Loaded', text: 'text-body', dot: 'bg-[var(--brand-text-muted-soft)]' };
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-warning-soft px-2.5 py-2 text-[11.5px] leading-snug text-body">
      <SeverityIcon severity="warning" className="mt-px" />
      <span className="min-w-0">{children}</span>
    </div>
  );
}

function Mono({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-[11px] font-medium text-fg">{children}</span>;
}

function Legend({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="inline font-medium text-body">{term}: </dt>
      <dd className="inline">{children}</dd>
    </div>
  );
}
