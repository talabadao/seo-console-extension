import type { PageReport } from '../types';
import type { DiffRow, DiffStatus, SourceSnapshot } from './types';

/**
 * Compare the rendered DOM (what the user sees) against the raw server HTML
 * (close to what Googlebot's initial fetch sees). SEO-critical values that
 * exist only after JS runs are flagged as a risk.
 */
export function diffRenderedVsSource(report: PageReport, src: SourceSnapshot): DiffRow[] {
  const firstH1 = report.headings.find((h) => h.level === 1)?.text ?? null;
  const h1Count = report.headings.filter((h) => h.level === 1).length;

  const rows: DiffRow[] = [
    textRow('Title', report.meta.title, src.title, true),
    textRow('Meta description', report.meta.description, src.description, true),
    textRow('Canonical', report.meta.canonical, src.canonical, true),
    textRow('Meta robots', report.meta.robots, src.metaRobots, true),
    textRow('H1', firstH1, src.firstH1, true),
    textRow('Lang', report.meta.lang, src.lang, false),
    numRow('H1 count', h1Count, src.h1Count),
    numRow('Headings', report.headings.length, src.headingCount),
    numRow('Links', report.links.total, src.linkCount),
    numRow('Images', report.images.length, src.imageCount),
    numRow('Word count', report.wordCount, src.wordCount),
  ];
  return rows;
}

function textRow(field: string, rendered: string | null, source: string | null, critical: boolean): DiffRow {
  const r = (rendered ?? '').trim();
  const s = (source ?? '').trim();
  let status: DiffStatus;
  if (r === s) status = 'same';
  else if (r && !s) status = 'rendered-only';
  else if (!r && s) status = 'source-only';
  else status = 'changed';
  return { field, rendered: disp(rendered), source: disp(source), status, risk: status === 'rendered-only' && critical };
}

function numRow(field: string, rendered: number, source: number): DiffRow {
  // Word/heading/link counts drift slightly; only flag a meaningful gap.
  const status: DiffStatus = rendered === source ? 'same' : 'changed';
  return { field, rendered: String(rendered), source: String(source), status, risk: false };
}

function disp(v: string | null): string {
  return v == null || v.trim() === '' ? '—' : v.trim();
}

export interface DiffSummary {
  text: string;
  /** Whether a crawler that skips JavaScript would miss something that matters. */
  matters: boolean;
}

const NAMES: Record<string, string> = {
  Title: 'title',
  'Meta description': 'description',
  Canonical: 'canonical',
  'Meta robots': 'robots tag',
  H1: 'H1',
};

/** One line on what JavaScript changes, e.g. "Adds the H1 and 860 words". */
export function summarizeDiff(rows: DiffRow[]): DiffSummary {
  const key = rows.filter((r) => r.field in NAMES);
  const names = (status: DiffStatus) => key.filter((r) => r.status === status).map((r) => NAMES[r.field]!);
  const words = rows.find((r) => r.field === 'Word count');
  const gained = words ? Number(words.rendered) - Number(words.source) : 0;
  const bigGain = !!words && gained > Math.max(50, Number(words.source) * 0.2);

  const adds = names('rendered-only').map((n) => `the ${n}`);
  if (bigGain) adds.push(`${gained.toLocaleString('en-US')} words`);
  const parts = [
    adds.length && `adds ${join(adds)}`,
    names('changed').length && `changes ${join(names('changed').map((n) => `the ${n}`))}`,
    names('source-only').length && `removes ${join(names('source-only').map((n) => `the ${n}`))}`,
  ].filter(Boolean) as string[];
  if (!parts.length) return { text: 'Nothing important changes', matters: false };
  const text = join(parts);
  return { text: text[0]!.toUpperCase() + text.slice(1), matters: true };
}

function join(list: string[]): string {
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]!;
}
