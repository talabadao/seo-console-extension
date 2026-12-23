export interface RobotsDirectives {
  index: boolean;
  follow: boolean;
  /** Everything else the meta tag says, e.g. max-image-preview:large. */
  extras: string[];
  /** Whether the page has a robots meta tag at all. */
  declared: boolean;
  /** Restrictions that come only from the X-Robots-Tag header. */
  fromHeader: ('noindex' | 'nofollow')[];
}

const WITH_VALUE = /^(max-snippet|max-image-preview|max-video-preview|unavailable_after)$/;

/** What the robots meta tag and the X-Robots-Tag header together tell Googlebot. */
export function robotsDirectives(meta: string | null, header: string | null): RobotsDirectives {
  const m = split(meta ?? '');
  const h = headerForGooglebot(header ?? '');
  const off = (list: string[], word: 'noindex' | 'nofollow') => list.includes(word) || list.includes('none');
  return {
    index: !off(m, 'noindex') && !off(h, 'noindex'),
    follow: !off(m, 'nofollow') && !off(h, 'nofollow'),
    extras: m.filter((d) => !/^(index|noindex|follow|nofollow|none|all)$/.test(d)),
    declared: m.length > 0,
    fromHeader: (['noindex', 'nofollow'] as const).filter((w) => off(h, w) && !off(m, w)),
  };
}

function split(value: string): string[] {
  return value
    .toLowerCase()
    .split(',')
    .map((d) => d.trim().replace(/\s*:\s*/, ':'))
    .filter(Boolean);
}

/** A header value may start with a bot's name ("otherbot: noindex, nofollow"); keep Googlebot's part. */
function headerForGooglebot(value: string): string[] {
  const out: string[] = [];
  let bot: string | null = null;
  for (const part of split(value)) {
    const m = part.match(/^([\w-]+):(.*)$/);
    let directive = part;
    if (m && !WITH_VALUE.test(m[1]!)) {
      bot = m[1]!;
      directive = m[2]!.trim();
    }
    if (directive && (bot === null || bot === 'googlebot')) out.push(directive);
  }
  return out;
}
