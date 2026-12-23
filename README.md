# SEO Console

A Chrome (Manifest V3) extension that inspects on-page SEO for the active tab and
shows everything in a **Side Panel**: HTTP status & redirects, meta tags,
heading outline, images, links, Open Graph /
Twitter cards, JSON-LD structured data, a `site:` index check, robots.txt and
sitemap details, a rendered-vs-source diff, and a broken-link checker. Headings,
links and images can be highlighted on the page.

Built with **WXT + React + TypeScript + Tailwind CSS v4**, styled with the
**SEO Console design system** (Euclid Circular A, ink-based neutrals, light + dark).

| Light | Dark |
|---|---|
| ![Summary – light](docs/ui-summary.png) | ![Summary – dark](docs/ui-summary-dark.png) |

---

## Features

| Area | Details |
|------|---------|
| **HTTP** | Status code (2xx/3xx/4xx/5xx) and redirect chain. Captured via `chrome.webRequest`; falls back to the Performance API. A `noindex`/`nofollow` in the `X-Robots-Tag` header shows on the Meta robots line. |
| **Meta** | `title`, `description`, `canonical`, `robots`, `lang`, `charset`, `viewport`, `hreflang`. |
| **Title & description length** | Measured in **pixels** (not characters) against Google's desktop truncation budget, and flagged in the Summary when too wide. |
| **Headings** | Full H1–H6 outline, click-to-highlight, with checks for missing/multiple H1, skipped levels, empty headings. |
| **Images** | Missing `alt`, empty `alt` (decorative), missing `width`/`height` (CLS), format, natural size, transfer size, large-image flag. |
| **Links** | Internal vs external, `nofollow`/`sponsored`/`ugc`, empty link text. Filter + counts. |
| **Social** | Open Graph & Twitter Card preview + raw key/values. |
| **Schema** | JSON-LD as readable property rows (`@graph` opened up, breadcrumbs as a trail), with the raw JSON one click away. Invalid blocks show the parser's error. |
| **Rules engine** | ~25 rules → issues with severity (error/warning/info), an SEO score, and a highlight target per issue. |
| **Export** | Report (JSON), Issues (CSV), Links (CSV). |
| **Index check** *(v2.6)* | *Check index* searches Google for `site:<this URL>` in a background tab, reads the results and closes the tab. The page itself must be among them: *Indexed*, *Not found*, *Still indexed* (the page now says `noindex`) or *Not sure*. A captcha or unknown layout is reported as such, never as "not found". Runs only on click, one search each; the URL (without campaign parameters) goes to Google. |
| **robots.txt** | Who may crawl the page (Googlebot, Bingbot, GPTBot…), the rule that decides for each (most specific group, longest match, `*`/`$`), and the file with that line marked. |
| **Sitemaps** *(v2.6)* | Reads the sitemaps named in robots.txt (else `/sitemap.xml`), follows indexes, handles `.gz` and text lists, and says whether this page is listed and in which file. 30 files per go; until all are read it never claims "not listed". |
| **Rendered vs source** *(Phase 2)* | Diffs the live DOM against the raw server HTML and flags SEO elements that exist **only after JavaScript runs** (crawlers may miss them). |
| **Broken-link checker** *(Phase 2)* | Checks every link from the background worker (HEAD→GET, 5 concurrent, 8 s timeout, cached). 401/403/405/429 → "unknown" to avoid false positives from WAFs. |
| **Core Web Vitals** *(Phase 3)* | LCP, INP, CLS, FCP, TTFB measured live via `PerformanceObserver`, colour-rated against Google's thresholds (good / needs-improvement / poor). |
| **SPA re-scan** *(Phase 3)* | A `MAIN`-world script patches `history.pushState`/`replaceState` and bridges to the extension via a DOM event, so single-page-app route changes auto re-analyze. |
| **Settings** *(Phase 3)* | Adjustable rule thresholds (title/description pixel budgets, large-image size), saved to `chrome.storage.local`; the page re-scores on save. |
| **Page tools** *(v1.1)* | A Tools tab: toggle **Disable JavaScript** for the site (via `chrome.contentSettings`, reloads the page so you see it as a crawler does) and **Outline headings** (a colour-coded, labelled border on every H1–H6). |
| **Image previews** *(v1.1)* | The Images tab shows an inline thumbnail and the full URL (with copy) of every image. |
| **Technology detection** *(v1.2)* | A Tech tab that fingerprints the page's stack (CMS, frameworks, JS libraries, analytics, ads, CDN, server, WordPress plugins…) from script/link URLs, response headers and markup — grouped by category with versions and bundled brand logos (sources in `public/tech/SOURCES.md`; no external requests). |
| **Summary copy + sized headings** *(v1.2)* | Copy buttons on canonical/title/description/robots; the Headings outline sizes text by level (H1 largest → H6 smallest). |
| **More page tools** *(v1.3)* | Tools tab adds Disable cookies, Disable popups (content settings), Outline links (solid follow / dashed nofollow) and a Display ruler (crosshair + drag-to-measure). |
| **UI polish** *(v1.3)* | Brand logos for most detected techs; Links show follow (solid) vs nofollow (dashed) borders; Headings wrap long text; Audit values wrap fully with copy buttons; the header is slimmed to theme + hard-reload (Ctrl+Shift+R equivalent). |
| **Google tags** *(v2.4)* | The Tags tab nests GA4, Google Ads, Floodlight and UA tags under the **GTM container that wraps them**, read from each container's published `gtm.js` (`lib/gtags/container.ts`). Status per tag: *Hit sent* (a measurement request was seen), *Loaded*, or *Not on this page* (only set up in the container). |

Four tabs, all visible at any panel width: **Summary · Tags · Tech · Tools**.

The Summary is one column: status, redirects and index state; title, description, meta robots and canonical; speed;
the heading outline; robots.txt and sitemap; images; then links, schema, social, languages and what JavaScript changes.
Each row says the result without a click and opens in place for the detail. Solid pills are kept for codes and
verdicts (200/301/404, index/noindex, speed, index state); everything else is coloured text. Doctype, viewport and
page language only show up when something is wrong with them.

| Tech | robots.txt + sitemap | Tools |
|---|---|---|
| ![Tech](docs/ui-tech.png) | ![robots.txt and sitemap](docs/ui-crawl.png) | ![Tools](docs/ui-tools.png) |

The extension auto-re-analyzes when you switch tabs or a page finishes loading.

---

## Design & theming

Styled to the **SEO Console brand** (design system in `talabadao/seo-console-official`,
`.claude/skills/seo-console-design`):

- **Typeface:** Euclid Circular A, self-hosted as woff2 (`public/fonts/`, weights
  400/500/600/700, ~135 KB total) and wired via `@font-face` in `style.css`. No
  webfont request at runtime.
- **Tokens, not hex:** brand CSS variables (`--brand-*`, `--sev-*`) are defined once in
  `style.css` and mapped to Tailwind utilities with `@theme inline`, so components use
  semantic classes (`bg-card`, `text-ink`, `border-hairline`, `text-accent`,
  `bg-error-soft`…) and never inline colors.
- **Light + dark:** both are first-class. Default follows the OS (`prefers-color-scheme`);
  a header toggle cycles **system → light → dark** and persists per viewer. Dark uses
  `data-theme="dark"` on `:root`.
- **Data-honesty:** every severity is an **icon + color** (error = red triangle,
  warning = amber circle, notice = blue info), never color alone. The score card follows
  the brand overview pattern: a score, a word (Good / Needs work…), a one-line definition,
  and an Errors / Warnings / Notices summary with bars. Numbers use tabular figures.
- **Ink primary, accent blue for selection only:** one primary action per view; accent
  blue is used for the selected tab, links and focus rings, not as a fill.

---

## Quick start

```bash
npm install        # also runs `wxt prepare`
npm run dev        # launches Chrome with the extension loaded + HMR
```

Then click the toolbar icon to open the side panel.

### Build a production bundle / load unpacked

```bash
npm run build
```

Then in Chrome: **chrome://extensions → enable Developer mode → Load unpacked →**
select `.output/chrome-mv3`.

### Other scripts

```bash
npm run compile    # strict type-check (tsc --noEmit)
npm run zip        # package for the Chrome Web Store
npm run build:firefox
```

---

## Architecture

```
entrypoints/
  background.ts         Service worker: captures main-frame status/redirects/headers
                        via webRequest, keyed by tabId in chrome.storage.session.
  content.ts            Isolated world: runs collectors & Core Web Vitals observers,
                        fetches raw source HTML & robots.txt, highlights elements,
                        relays SPA URL changes.
  history.content.ts    MAIN world: patches history.pushState → DOM event bridge.
  sidepanel/            React UI: Summary (Summary, Crawl, Panels, Section, IndexPill),
                        Tags, Tech, Tools. sitemaps.ts reads sitemaps, indexChecks.ts
                        keeps site: answers.
    style.css           @font-face, brand tokens (light/dark), @theme inline.
public/fonts/           Euclid Circular A woff2 (self-hosted).
lib/
  collectors/           Pure DOM readers (meta, headings, images, links, schema,
                        social, source, vitals).
  rules/                One file per category; each exports Rule[] (id + evaluate()).
  audit/                Phase 2 pure logic: robots.ts (parse + Googlebot eval),
                        diff.ts (rendered-vs-source), directives.ts (robots meta + header),
                        sitemap.ts (parse + find a page), probe.ts (classify).
  indexcheck.ts         site: query and what its results mean (read by collectors/serp.ts).
  schema-view.ts        JSON-LD → property rows.
  url.ts                Comparing and shortening addresses.
  vitals.ts             Core Web Vitals thresholds + ratings (pure).
  settings.ts           User rule thresholds (storage-backed singleton).
  collectors/outline.ts Injects the outline-headings overlay (Tools tab).
  tech/                 v1.2: rules.ts (fingerprint table), detect.ts (engine),
                        types.ts — technology detection.
  report.ts             Merges DOM + HTTP, computes pixel widths, runs rules, scores.
  pixel-width.ts        Canvas-based SERP pixel measurement.
  export.ts             JSON / CSV serializers.
  messaging.ts, types.ts
```

**Data flow:** the side panel asks the content script for a `DomCollection` and
the background worker for the `HttpRecord`, then `buildReport()` merges them,
runs the rules, and renders. While the Summary is in view the content script also
fetches the raw source HTML and robots.txt, the side panel reads the sitemaps, and
on request the background worker checks links cross-origin (it has the host grant,
so it isn't blocked by CORS) or runs one `site:` search. The broken-link checker **streams** each result
back via `runtime.sendMessage`. Collectors, rules and the audit logic are pure
functions over plain objects, so they're trivially testable (see below).

---

## Testing

The project ships with check scripts (in `test/`):

```bash
npm run test:unit    # rules engine + report assembler against a synthetic page
npm run test:audit   # robots.txt matching, robots directives, sitemaps, site: verdicts,
                     # source diff, schema rows, URLs, Core Web Vitals ratings
npm run test:tech    # technology detection (scripts/headers/markup, versions, dedupe)
npm run test:e2e     # loads the built extension in Chromium (Playwright) and drives the
                     # live pipeline: webRequest, content collectors, Core Web Vitals,
                     # source fetch, robots.txt, broken-link checker, SPA detection,
                     # outline-headings toggle and technology signals
npm test             # unit + audit + tech + build + e2e, in sequence
```

Current coverage: **15** unit, **32** audit, **22** tech, **43** e2e checks.

> The e2e test launches the **full** Chromium build (`channel: 'chromium'`) —
> Playwright's headless shell can't load extensions. Install it once with
> `npx playwright install chromium`.

---

## Known MV3 caveat (and how it's handled)

An MV3 service worker is torn down when idle. On a **cold start**, the very first
`webRequest` events of a navigation can be delivered before the worker finishes
registering its listeners, so a redirect's `onBeforeRedirect` can occasionally be
missed. SEO Console handles this by **cross-checking the Performance API's
`navigation.redirectCount`** — so "page was redirected" is still reported even
when the detailed hop list isn't captured. Status code has the same fallback
(`PerformanceNavigationTiming.responseStatus`).

The extension can't run on `chrome://` pages, the Chrome Web Store, or PDFs; the
UI shows a clear message in those cases.

---

## Permissions

`activeTab`, `scripting`, `storage`, `sidePanel`, `webRequest`, `tabs`, and
`host_permissions: <all_urls>`.

`<all_urls>` is required for `webRequest` to read status codes/headers and for
the background worker to check cross-origin links. It's declared up front so
**Load unpacked** works instantly. For the Web Store release, consider moving it
to `optional_host_permissions` and requesting it on demand (status still works
via the Performance API fallback, and link checking can be gated behind the
grant).

---

## Roadmap

- **Phase 1 — done:** HTTP/redirects, meta, pixel SERP preview, headings, images,
  links, social, schema, rules engine, export, highlight-on-page.
- **Phase 2 — done:** broken-link checker, robots.txt + indexability, sitemap
  discovery, rendered-vs-source diff (Audit tab).
- **Phase 3 — done:** Core Web Vitals, SPA re-scan on `history.pushState`, a
  settings page for rule thresholds.
- **Phase 4 — done:** multi-page crawl with aggregated reporting (removed in v1.1 as unnecessary).
- **v1.1 — done:** COMMON overview Summary, visual redirect trace with copy buttons,
  image thumbnails, Tools tab (Disable JavaScript, Outline headings).
- **v1.2 — done:** Technology detection tab (Wappalyzer-style), copy buttons on more
  Summary fields, size-by-level heading outline.
- **v1.3 — done:** bundled brand logos, more Tools (disable cookies/popups, outline
  links, ruler), link follow/nofollow borders, wrapping Headings/Audit with copy,
  slimmed header with a cache-bypass hard reload.
- **v2.6 — done:** one-column Summary, `site:` index check, robots.txt per bot, sitemap reader.
- **Deferred (pre-publish):** optional host-permission flow — moving `<all_urls>`
  to `optional_host_permissions` with dynamic content-script registration and an
  `activeTab` fallback. It trades the frictionless multi-tab UX for a smaller
  install warning, and its granted/ungranted paths can't be verified in headless
  Playwright, so it's best done with manual QA at Web Store submission. Chrome's
  native per-site access controls already let users restrict the extension.
- **Phase 5 — ideas:** cross-subdomain crawl (via an offscreen document), scheduled
  exports, saved audits / history.
