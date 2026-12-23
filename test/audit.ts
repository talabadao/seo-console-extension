import { botAccess, parseRobots, evaluateRobots } from '../lib/audit/robots';
import { classify } from '../lib/audit/probe';
import { diffRenderedVsSource, summarizeDiff } from '../lib/audit/diff';
import { robotsDirectives } from '../lib/audit/directives';
import { findInSitemaps, newest, parseSitemap, type SitemapFile } from '../lib/audit/sitemap';
import { judgeSerp, siteSearchUrl } from '../lib/indexcheck';
import { schemaViews } from '../lib/schema-view';
import { cleanUrl, compareUrls, pathOf, shortUrl } from '../lib/url';
import { rate } from '../lib/vitals';
import type { PageReport } from '../lib/types';
import type { SourceSnapshot } from '../lib/audit/types';

let pass = 0;
let total = 0;
function check(name: string, ok: boolean) {
  total++;
  if (ok) pass++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'}  ${name}`);
}

// ── robots.txt parsing + Googlebot evaluation ──
const robotsTxt = `
User-agent: *
Disallow: /private
Disallow: /tmp
Allow: /private/public

User-agent: Googlebot
Disallow: /no-google$
Allow: /

Sitemap: https://example.com/sitemap.xml
Sitemap: https://example.com/news.xml
`;
const parsed = parseRobots(robotsTxt);
check('sitemaps parsed (2)', parsed.sitemaps.length === 2);

const g = (p: string) => evaluateRobots(parsed, p, 'googlebot');
check('googlebot group: / allowed', g('/').allowed === true);
check('googlebot group: /no-google blocked ($ anchor)', g('/no-google').allowed === false);
check('googlebot group: /no-google/x allowed ($ anchors end)', g('/no-google/x').allowed === true);

const s = (p: string) => evaluateRobots(parsed, p, 'bingbot'); // falls back to *
check('star group: /private blocked', s('/private').allowed === false);
check('star group: /private/public allowed (Allow longest-match wins)', s('/private/public').allowed === true);
check('star group: / allowed', s('/').allowed === true);
check('matched rule reported', s('/private').matchedRule === 'Disallow: /private');

const wild = parseRobots('User-agent: *\nDisallow: /*.pdf$');
check('wildcard: /a/b.pdf blocked', evaluateRobots(wild, '/a/b.pdf').allowed === false);
check('wildcard: /a/b.pdfx allowed ($ anchor)', evaluateRobots(wild, '/a/b.pdfx').allowed === true);

const empty = parseRobots('User-agent: *\nDisallow:');
check('empty Disallow = allow all', evaluateRobots(empty, '/anything').allowed === true);

// ── classify ──
check('classify 200 → ok', classify(200, false) === 'ok');
check('classify 200 redirected → redirect', classify(200, true) === 'redirect');
check('classify 301 → redirect', classify(301, false) === 'redirect');
check('classify 404 → broken', classify(404, false) === 'broken');
check('classify 500 → broken', classify(500, false) === 'broken');
check('classify 403 → unknown (WAF-safe)', classify(403, false) === 'unknown');
check('classify 429 → unknown', classify(429, false) === 'unknown');

// ── rendered vs source diff ──
const report = {
  meta: { title: 'T', description: 'D rendered', canonical: 'https://x/c', robots: null, lang: 'en' },
  headings: [{ level: 1, text: 'Injected H1', selector: 'h1' }],
  links: { total: 10 },
  images: [{}, {}],
  wordCount: 100,
} as unknown as PageReport;
const source: SourceSnapshot = {
  ok: true,
  status: 200,
  title: 'T',
  description: 'D source',
  canonical: null, // present only after JS → risk
  metaRobots: null,
  lang: 'en',
  firstH1: null, // H1 injected by JS → risk
  h1Count: 0,
  headingCount: 0,
  linkCount: 10,
  imageCount: 2,
  wordCount: 100,
};
const diffs = diffRenderedVsSource(report, source);
const byField = (f: string) => diffs.find((d) => d.field === f)!;
check('diff: Title same', byField('Title').status === 'same');
check('diff: Description changed', byField('Meta description').status === 'changed');
check('diff: Canonical rendered-only + risk', byField('Canonical').status === 'rendered-only' && byField('Canonical').risk);
check('diff: H1 rendered-only + risk', byField('H1').risk === true);
check('diff: Links count same', byField('Links').status === 'same');

const same = (field: string, v: string) => ({ field, rendered: v, source: v, status: 'same' as const, risk: false });
check('diff summary: added and changed', summarizeDiff(diffs).text === 'Adds the canonical and the H1 and changes the description');
check(
  'diff summary: words gained',
  summarizeDiff([{ field: 'Word count', rendered: '1240', source: '380', status: 'changed', risk: false }]).text === 'Adds 860 words',
);
check('diff summary: small drift is not news', !summarizeDiff([{ field: 'Word count', rendered: '1010', source: '1000', status: 'changed', risk: false }]).matters);
check('diff summary: nothing', summarizeDiff([same('Title', 'T')]).matters === false);

// ── which bots may crawl, and the line that decides ──
const bots = parseRobots('User-agent: *\nDisallow: /admin/\nAllow: /\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /');
const access = (n: string, p = '/en/suites') => botAccess(bots, p).find((b) => b.name === n)!;
check('bots: Googlebot allowed by Allow: /', access('Googlebot').allowed && access('Googlebot').rule === 'Allow: /');
check('bots: GPTBot and ClaudeBot blocked', !access('GPTBot').allowed && !access('ClaudeBot').allowed);
check('bots: deciding line number', evaluateRobots(bots, '/en/suites').matchedLine === 3);
const specific = parseRobots('User-agent: Googlebot\nDisallow: /a\n\nUser-agent: Googlebot-Image\nDisallow: /b\n\nUser-agent: Googlebot\nDisallow: /c');
check('bots: most specific group wins', evaluateRobots(specific, '/a', 'Googlebot-Image').allowed && !evaluateRobots(specific, '/b', 'Googlebot-Image').allowed);
check('bots: repeated groups add up', !evaluateRobots(specific, '/a').allowed && !evaluateRobots(specific, '/c').allowed);
check('bots: "bot" is not Googlebot', evaluateRobots(parseRobots('User-agent: bot\nDisallow: /'), '/').allowed);
check('bots: version in the name is ignored', !evaluateRobots(parseRobots('User-agent: Googlebot/2.1\nDisallow: /'), '/').allowed);

// ── robots meta tag + X-Robots-Tag ──
const dir = robotsDirectives('index, follow, max-image-preview:large', null);
check('directives: index, follow + extras', dir.index && dir.follow && dir.extras.join() === 'max-image-preview:large');
check('directives: not set means index, follow', robotsDirectives(null, null).index && !robotsDirectives(null, null).declared);
check('directives: none = noindex, nofollow', !robotsDirectives('none', null).index && !robotsDirectives('none', null).follow);
const viaHeader = robotsDirectives('index, follow', 'noindex');
check('directives: noindex from the header is caught', !viaHeader.index && viaHeader.follow && viaHeader.fromHeader.join() === 'noindex');
check('directives: header for another bot is ignored', robotsDirectives(null, 'otherbot: noindex, nofollow').index);
check('directives: header for Googlebot counts', !robotsDirectives(null, 'otherbot: nofollow, googlebot: noindex').index);
check('directives: unavailable_after is not a bot name', !robotsDirectives(null, 'unavailable_after: 25 Jun 2030, noindex').index);

// ── URLs ──
check('url: campaign parameters dropped', cleanUrl('https://a.com/x?utm_source=n&id=3&gclid=z#top') === 'https://a.com/x?id=3');
check('url: untouched query keeps its encoding', cleanUrl('https://a.com/x?q=a%20b') === 'https://a.com/x?q=a%20b');
check('url: same page after campaign parameters', compareUrls('https://a.com/x?utm_source=n', 'https://a.com/x') === 'same');
check('url: other parameters', compareUrls('https://a.com/x?page=2', 'https://a.com/x') === 'params');
check('url: slash, www or protocol differ', ['https://a.com/x/', 'https://www.a.com/x', 'http://a.com/x'].every((u) => compareUrls('https://a.com/x', u) === 'variant'));
check('url: another page', compareUrls('https://a.com/x', 'https://a.com/y') === 'other');
check('url: percent-encoding is the same page', compareUrls('https://a.com/ph%C3%B2ng', 'https://a.com/ph%c3%b2ng') === 'same');
check('url: display forms', shortUrl('https://a.com/') === 'a.com' && pathOf('https://a.com/x?y=1', 'https://a.com/') === '/x?y=1' && pathOf('https://b.com/x', 'https://a.com/') === 'b.com/x');

// ── sitemaps ──
const urlset = parseSitemap(`<?xml version="1.0"?><!-- <url><loc>https://a.com/commented</loc></url> -->
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="x">
<url><loc> https://a.com/x?a=1&amp;b=2 </loc><lastmod>2026-11-03</lastmod><image:image><image:loc>https://a.com/i.jpg</image:loc></image:image></url>
<url><image:image><image:loc>https://a.com/j.jpg</image:loc></image:image><loc><![CDATA[https://a.com/y]]></loc><lastmod>2026-12-12T08:00:00+07:00</lastmod></url>
</urlset>`)!;
check('sitemap: page addresses only, entities and CDATA read', urlset.kind === 'urls' && urlset.entries.map((e) => e.loc).join(' ') === 'https://a.com/x?a=1&b=2 https://a.com/y');
check('sitemap: newest date', newest(urlset.entries) === '2026-12-12T08:00:00+07:00');
const index = parseSitemap('<sitemapindex><sitemap><loc>https://a.com/s1.xml</loc><lastmod>2026-12-01</lastmod></sitemap><sitemap><loc>https://a.com/s2.xml</loc></sitemap></sitemapindex>')!;
check('sitemap: index', index.kind === 'index' && index.entries.length === 2 && index.entries[0]!.lastmod === '2026-12-01');
check('sitemap: prefixed tags', parseSitemap('<sm:urlset xmlns:sm="x"><sm:url><sm:loc>https://a.com/p</sm:loc></sm:url></sm:urlset>')?.entries[0]?.loc === 'https://a.com/p');
check('sitemap: plain text list', parseSitemap('https://a.com/1\nhttps://a.com/2\n')?.entries.length === 2);
check('sitemap: an HTML page is not a sitemap', parseSitemap('<!doctype html><html><body>Not found</body></html>') === null);

const file = (urls: string[], state: SitemapFile['state'] = 'read'): SitemapFile => ({ url: 'https://a.com/s.xml', parent: null, state, status: 200, kind: 'urls', urls, lastmod: null });
const find = (files: SitemapFile[], page: string, canonical: string | null = null) => findInSitemaps({ declared: true, files }, page, canonical);
check('listing: exact', find([file(['https://a.com/x'])], 'https://a.com/x?utm_source=n').match === 'listed');
check('listing: raw UTF-8 address', find([file(['https://a.com/phòng'])], 'https://a.com/ph%C3%B2ng').match === 'listed');
check('listing: home page', find([file(['https://a.com/x', 'https://a.com'])], 'https://a.com/').match === 'listed');
check('listing: trailing slash is another version', find([file(['https://a.com/x/'])], 'https://a.com/x').match === 'variant');
check('listing: exact beats an earlier near miss', find([file(['https://a.com/x/', 'https://a.com/x'])], 'https://a.com/x').match === 'listed');
check('listing: canonical', find([file(['https://a.com/y'])], 'https://a.com/x', 'https://a.com/y').match === 'canonical');
check('listing: longer address is not the page', find([file(['https://a.com/x/deep'])], 'https://a.com/x').match === 'none');
const partial = find([file(['https://a.com/y']), file([], 'unread')], 'https://a.com/x');
check('listing: unread files leave it open', partial.match === 'none' && !partial.complete);

// ── site: check ──
const page = 'https://www.a.com/en/suites';
const hits = (links: string[], more = false) => judgeSerp({ kind: 'results', links, more }, page);
check('site: query has no protocol or campaign parameters', siteSearchUrl(page + '?utm_source=x') === 'https://www.google.com/search?q=site%3Awww.a.com%2Fen%2Fsuites&hl=en');
check('site: the page itself is there', hits(['https://www.a.com/en/suites/river', 'https://www.a.com/en/suites/']) === 'found');
check('site: only deeper pages, one screen of results', hits(['https://www.a.com/en/suites/river']) === 'missing');
check('site: only deeper pages, more results to come', hits(['https://www.a.com/en/suites/river'], true) === 'unsure');
check('site: nothing', judgeSerp({ kind: 'empty' }, page) === 'missing');
check('site: an unknown layout is never "not found"', judgeSerp({ kind: 'unreadable' }, page) === 'error');
check('site: captcha', judgeSerp({ kind: 'captcha' }, page) === 'captcha');

// ── schema ──
const [hotel] = schemaViews({
  '@context': 'https://schema.org', '@type': 'Hotel', name: 'An Hoa',
  address: { '@type': 'PostalAddress', streetAddress: '12 Riverside', addressLocality: 'Hoi An', addressCountry: { '@type': 'Country', name: 'VN' } },
  aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.8, reviewCount: '612' },
  image: ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg'], offers: { '@type': 'Offer', price: 120, priceCurrency: 'USD' }, empty: '',
});
const row = (k: string) => hotel!.rows.find((x) => x.key === k)?.value;
check('schema: address', row('address') === '12 Riverside, Hoi An, VN');
check('schema: rating', row('aggregateRating') === '4.8 from 612 reviews');
check('schema: long list shortened', row('image') === 'a.jpg, b.jpg, c.jpg and 2 more');
check('schema: offer', row('offers') === '120 USD');
check('schema: context, type and empty values left out', !hotel!.rows.some((x) => /^@|empty/.test(x.key)));
const graph = schemaViews({ '@context': 'x', '@graph': [{ '@type': 'WebPage' }, { '@type': 'BreadcrumbList', itemListElement: [{ position: 2, item: { name: 'Rooms' } }, { position: 1, name: 'Home' }] }] });
check('schema: @graph opened up', graph.map((v) => v.type).join() === 'WebPage,BreadcrumbList');
check('schema: breadcrumb in order', graph[1]!.trail?.join('>') === 'Home>Rooms');

// ── Core Web Vitals ratings ──
check('vitals: LCP 2000ms → good', rate('lcp', 2000) === 'good');
check('vitals: LCP 3000ms → needs-improvement', rate('lcp', 3000) === 'needs-improvement');
check('vitals: LCP 5000ms → poor', rate('lcp', 5000) === 'poor');
check('vitals: CLS 0.05 → good', rate('cls', 0.05) === 'good');
check('vitals: CLS 0.30 → poor', rate('cls', 0.3) === 'poor');
check('vitals: INP null → none', rate('inp', null) === 'none');

console.log(`\n${pass}/${total} checks passed`);
if (pass !== total) throw new Error(`${total - pass} check(s) failed`);
