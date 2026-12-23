// Phase 2 audit data model: rendered-vs-source diff, robots.txt,
// sitemaps, and broken-link checking.

/** The comparable subset of a page, collected from the *raw* server HTML. */
export interface SourceSnapshot {
  ok: boolean;
  status: number | null;
  error?: string;
  title: string | null;
  description: string | null;
  canonical: string | null;
  metaRobots: string | null;
  lang: string | null;
  firstH1: string | null;
  h1Count: number;
  headingCount: number;
  linkCount: number;
  imageCount: number;
  wordCount: number;
}

export type DiffStatus = 'same' | 'changed' | 'rendered-only' | 'source-only';

export interface DiffRow {
  field: string;
  rendered: string;
  source: string;
  status: DiffStatus;
  /** rendered-only on an SEO-critical field → Googlebot may miss it. */
  risk: boolean;
}

export interface RobotsRule {
  allow: boolean;
  path: string;
  /** 1-based line in the file. */
  line: number;
}
export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}
export interface RobotsParsed {
  groups: RobotsGroup[];
  sitemaps: string[];
}

export interface RobotsCheck {
  found: boolean;
  status: number | null;
  /** Whether the current URL is crawlable for Googlebot per robots.txt. */
  allowed: boolean;
  matchedRule: string | null;
  matchedLine: number | null;
  /** The user-agent group that matched ("googlebot" or "*"). */
  appliedGroup: string | null;
  sitemaps: string[];
}

export interface BotAccess {
  name: string;
  allowed: boolean;
  /** The rule that decides; null when none matches, which means allowed. */
  rule: string | null;
}

/** robots.txt as fetched, with who may crawl this page. */
export interface RobotsReport extends RobotsCheck {
  url: string;
  text: string;
  bots: BotAccess[];
}

export type ProbeState = 'ok' | 'redirect' | 'broken' | 'unknown' | 'checking';

export interface AuditResult {
  source: SourceSnapshot;
  diffs: DiffRow[];
  robots: RobotsReport;
}

// ── Broken-link checking ──────────────────────────────────────────────────
export type LinkState = ProbeState;

export interface LinkResult {
  url: string;
  state: LinkState;
  status: number | null;
}
