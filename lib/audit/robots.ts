import type { BotAccess, RobotsCheck, RobotsGroup, RobotsParsed, RobotsRule } from './types';

/** Parse a robots.txt document into groups + sitemap URLs. */
export function parseRobots(text: string): RobotsParsed {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;

  for (const [i, rawLine] of text.split(/\r?\n/).entries()) {
    const line = rawLine.split('#')[0]!.trim();
    if (!line) continue;
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const field = line.slice(0, idx).trim().toLowerCase();
    const value = line.slice(idx + 1).trim();

    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (field === 'allow' || field === 'disallow') {
      if (!current) {
        current = { agents: ['*'], rules: [] };
        groups.push(current);
      }
      current.rules.push({ allow: field === 'allow', path: value, line: i + 1 });
      lastWasAgent = false;
    } else if (field === 'sitemap') {
      if (value) sitemaps.push(value);
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

/** The product name in a user-agent line: "Googlebot/2.1" → "googlebot". */
const token = (agent: string) => agent.match(/^[a-z_-]+/)?.[0] ?? '';

/** The rules for a user-agent: its most specific group (repeated groups add up), else "*". */
function pickGroup(parsed: RobotsParsed, ua: string): { rules: RobotsRule[]; name: string | null } {
  const lower = ua.toLowerCase();
  let best = '';
  for (const g of parsed.groups) {
    for (const a of g.agents) {
      const t = token(a);
      if (t.length > best.length && lower.startsWith(t)) best = t;
    }
  }
  const has = (g: RobotsGroup) => (best ? g.agents.some((a) => token(a) === best) : g.agents.includes('*'));
  const groups = parsed.groups.filter(has);
  return { rules: groups.flatMap((g) => g.rules), name: groups.length ? best || '*' : null };
}

/** Translate a robots path pattern (* and $) into an anchored regex. */
function toRegExp(pattern: string): RegExp {
  let re = '';
  for (const ch of pattern) {
    if (ch === '*') re += '.*';
    else if (ch === '$') re += '$';
    else re += ch.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re);
}

/**
 * Approximate Googlebot robots.txt evaluation: the most specific matching rule
 * wins (longest pattern); Allow beats Disallow on a tie.
 */
export function evaluateRobots(parsed: RobotsParsed, pathWithQuery: string, ua = 'googlebot'): RobotsCheck {
  const { rules, name } = pickGroup(parsed, ua);
  const base: RobotsCheck = {
    found: true,
    status: null,
    allowed: true,
    matchedRule: null,
    matchedLine: null,
    appliedGroup: name,
    sitemaps: parsed.sitemaps,
  };

  let best: { allow: boolean; len: number; path: string; line: number } | null = null;
  for (const rule of rules) {
    if (rule.path === '') continue; // empty Disallow = allow all; empty Allow = no-op
    if (!toRegExp(rule.path).test(pathWithQuery)) continue;
    const len = rule.path.length;
    if (!best || len > best.len || (len === best.len && rule.allow && !best.allow)) {
      best = { allow: rule.allow, len, path: rule.path, line: rule.line };
    }
  }
  if (!best) return base;
  return {
    ...base,
    allowed: best.allow,
    matchedRule: `${best.allow ? 'Allow' : 'Disallow'}: ${best.path}`,
    matchedLine: best.line,
  };
}

/** Search engines first, then the AI crawlers sites most often block. */
const BOTS = [
  'Googlebot',
  'Googlebot-Image',
  'Bingbot',
  'Google-Extended',
  'GPTBot',
  'OAI-SearchBot',
  'ClaudeBot',
  'PerplexityBot',
];

export function botAccess(parsed: RobotsParsed, pathWithQuery: string): BotAccess[] {
  return BOTS.map((name) => {
    const { allowed, matchedRule } = evaluateRobots(parsed, pathWithQuery, name);
    return { name, allowed, rule: matchedRule };
  });
}
