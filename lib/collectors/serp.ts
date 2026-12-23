import type { SerpReading } from '../indexcheck';

/** Read a Google results page. Says "unreadable" rather than guess when nothing is recognised. */
export function readSerp(doc: Document, loc: Location): SerpReading {
  if (/^consent\./i.test(loc.hostname)) return { kind: 'consent' };
  if (loc.pathname.startsWith('/sorry/') || doc.querySelector('#captcha-form')) return { kind: 'captcha' };

  // An organic result is a link that wraps its own heading.
  const links = new Set<string>();
  for (const h3 of doc.querySelectorAll('#search h3, #rso h3, #main h3')) {
    const a = h3.closest('a[href]') as HTMLAnchorElement | null;
    const href = a && resultHref(a, loc);
    if (href) links.add(href);
  }
  if (links.size) return { kind: 'results', links: [...links], more: !!doc.querySelector('#pnnext, a[aria-label="Page 2"]') };
  if (/did not match any documents/i.test(doc.body?.innerText ?? '')) return { kind: 'empty' };
  return { kind: 'unreadable' };
}

function resultHref(a: HTMLAnchorElement, loc: Location): string | null {
  try {
    const u = new URL(a.href, loc.href);
    // Some layouts link through google.com/url?q=…
    const real = u.host === loc.host && u.pathname === '/url' ? (u.searchParams.get('q') ?? u.searchParams.get('url')) : u.href;
    return real && /^https?:/i.test(real) && new URL(real).host !== loc.host ? real : null;
  } catch {
    return null;
  }
}
