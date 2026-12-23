const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const PORT = 3123;
const EXT = require('path').join(__dirname, '..', '.output', 'chrome-mv3');

const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Test Page For SEO Console</title>
  <meta name="description" content="A short description for testing.">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="canonical" href="http://localhost:${PORT}/final">
  <meta property="og:title" content="OG Title">
  <meta property="og:image" content="http://localhost:${PORT}/img.png">
  <script src="https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js"></script>
  <script src="/gtm.js?id=GTM-TEST123"></script>
  <script src="https://www.googletagmanager.com/gtag/js?id=G-E2ETEST001"></script>
  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('config','G-E2ETEST001');gtag('config','G-RUNTIME001');ga('create','UA-99999-1','auto');</script>
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Acme"}</script>
</head>
<body>
  <h1>Main Heading</h1>
  <h2>Sub heading</h2>
  <h4>Skipped level heading</h4>
  <img src="/no-alt.jpg" width="100" height="80">
  <img src="/ok.png" alt="described" width="50" height="50">
  <a href="/internal">Internal link</a>
  <a href="https://external.example.com/x" target="_blank">External blank</a>
  <a href="/empty"></a>
  <p>Some body copy with several words to count for the word counter.</p>
</body>
</html>`;

const NOSTORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/warm') {
    res.writeHead(200, { ...NOSTORE, 'Content-Type': 'text/html' });
    return res.end('<!doctype html><title>warm</title>ok');
  }
  if (url === '/start') {
    res.writeHead(302, { ...NOSTORE, Location: '/dest' });
    return res.end();
  }
  if (url === '/404') {
    res.writeHead(404, { ...NOSTORE, 'Content-Type': 'text/html' });
    return res.end('not found');
  }
  if (url === '/robots.txt') {
    res.writeHead(200, { ...NOSTORE, 'Content-Type': 'text/plain' });
    return res.end(`User-agent: *\nDisallow: /secret\nAllow: /\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: http://localhost:${PORT}/sitemap.xml\n`);
  }
  if (url === '/sitemap.xml') {
    res.writeHead(200, { ...NOSTORE, 'Content-Type': 'application/xml' });
    const child = (f) => `<sitemap><loc>http://localhost:${PORT}/${f}</loc><lastmod>2026-12-12</lastmod></sitemap>`;
    return res.end(`<?xml version="1.0"?><sitemapindex>${child('sitemap-pages.xml')}${child('sitemap-gone.xml')}</sitemapindex>`);
  }
  if (url === '/sitemap-pages.xml') {
    res.writeHead(200, { ...NOSTORE, 'Content-Type': 'application/xml' });
    return res.end(`<urlset>${['dest', 'final', 'about'].map((u) => `<url><loc>http://localhost:${PORT}/${u}</loc></url>`).join('')}</urlset>`);
  }
  if (url === '/sitemap-gone.xml') {
    res.writeHead(404, { ...NOSTORE, 'Content-Type': 'text/html' });
    return res.end('gone');
  }
  if (url === '/dest' || url === '/final' || url === '/') {
    res.writeHead(200, { ...NOSTORE, 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex' });
    return res.end(PAGE_HTML);
  }
  if (url === '/gtm.js') {
    // A first-party GTM container: one tag that is on the page, two that aren't, and
    // one id taken from the data layer. Plus the parts of GTM's runtime we read.
    res.writeHead(200, { ...NOSTORE, 'Content-Type': 'application/javascript' });
    return res.end(`(function(){var data = {"resource": {"version":"1",
      "macros":[{"function":"__c","vtp_value":"G-E2ETEST001"},{"function":"__v","vtp_name":"ga4_id"}],
      "tags":[{"function":"__googtag","vtp_tagId":["macro",0]},{"function":"__googtag","vtp_tagId":"G-ELSEWHERE1"},
        {"function":"__googtag","vtp_tagId":["macro",1]},{"function":"__awct","vtp_conversionId":"825793576"}]}};
      window.google_tag_manager = {'GTM-TEST123': {dataLayer: {get: (k) => ({ga4_id: 'G-FROMPAGE01'})[k]}}};
      window.google_tag_data = {tidr: {container: {'G-RUNTIME001': {parent: {ctid: 'GTM-TEST123'}}}}};})();`);
  }
  if (url === '/xfo') {
    // Refuses to be framed — the Responsive Viewer's DNR rule must strip these.
    res.writeHead(200, {
      ...NOSTORE,
      'Content-Type': 'text/html; charset=utf-8',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'",
    });
    return res.end('<!doctype html><meta charset="utf-8"><title>xfo</title><div id="xfo-marker">framed-ok</div>');
  }
  // images / other
  res.writeHead(200, { ...NOSTORE, 'Content-Type': 'image/png' });
  res.end(Buffer.from('89504e470d0a1a0a', 'hex'));
});

// A stand-in for Google, so the site: check runs end to end without searching for real.
const GOOGLE_PORT = 3124;
const google = { mode: 'captcha', asked: [] };
function googleServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-console-e2e-'));
  const [key, cert] = ['key.pem', 'cert.pem'].map((f) => path.join(dir, f));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=www.google.com', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const tls = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  fs.rmSync(dir, { recursive: true });
  const hit = (u) => `<div><a href="${u}"><h3>Result</h3></a></div>`;
  const page = `http://localhost:${PORT}/dest`;
  return https.createServer(tls, (req, res) => {
    if (req.url.startsWith('/search')) google.asked.push(new URL(req.url, 'https://www.google.com').searchParams.get('q'));
    if (google.mode === 'captcha' && req.url.startsWith('/search')) {
      res.writeHead(302, { ...NOSTORE, Location: '/sorry/index?continue=x' });
      return res.end();
    }
    const body = {
      captcha: '<form id="captcha-form"></form>',
      deeper: `<div id="search">${hit(`${page}/deeper`)}</div>`,
      many: `<div id="search">${hit(`${page}/deeper`)}</div><a id="pnnext" href="/search?start=10">Next</a>`,
      found: `<div id="search">${hit(`${page}/deeper`)}${hit(`${page}#:~:text=x`)}</div>`,
      empty: '<div>Your search did not match any documents.</div>',
    }[google.mode];
    res.writeHead(200, { ...NOSTORE, 'Content-Type': 'text/html' });
    res.end(`<!doctype html><title>g</title><body>${body}</body>`);
  });
}

const assert = (name, ok) => {
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'}  ${name}`);
  return ok ? 1 : 0;
};

(async () => {
  await new Promise((r) => server.listen(PORT, r));
  const gserver = googleServer();
  await new Promise((r) => gserver.listen(GOOGLE_PORT, r));
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', // full build + new headless; headless_shell can't load extensions
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      // Google is the stand-in above; no other host resolves, so nothing leaves this machine.
      '--no-proxy-server',
      `--host-resolver-rules=MAP www.google.com:443 127.0.0.1:${GOOGLE_PORT}, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`,
      '--ignore-certificate-errors',
    ],
  });

  const warm = await context.newPage();
  // Warm-up navigation on a throwaway tab wakes the lazy MV3 service worker.
  await warm.goto(`http://localhost:${PORT}/warm`, { waitUntil: 'load' });
  let sw = context.serviceWorkers()[0];
  for (let i = 0; i < 30 && !sw; i++) {
    await warm.waitForTimeout(500);
    sw = context.serviceWorkers()[0];
  }
  if (!sw) {
    console.error('No service worker. workers=', context.serviceWorkers().length, 'bgPages=', context.backgroundPages().length);
    throw new Error('service worker never started');
  }
  await warm.waitForTimeout(300);

  // Measured navigation in a fresh tab: 302 /start -> 200 /dest, now that the
  // worker's webRequest listeners are registered.
  const page = await context.newPage();
  await page.goto(`http://localhost:${PORT}/start`, { waitUntil: 'load' });
  await page.waitForTimeout(800); // let onCompleted persist

  // Pull the HTTP record + DOM collection through the real extension plumbing.
  const result = await sw.evaluate(async (port) => {
    const tabs = await chrome.tabs.query({ url: `http://localhost:${port}/*` });
    const tab = tabs.find((t) => /\/dest$/.test(t.url)) || tabs[tabs.length - 1];
    const store = await chrome.storage.session.get(`http:${tab.id}`);
    const httpRec = store[`http:${tab.id}`] || null;
    let dom = null;
    try {
      dom = await chrome.tabs.sendMessage(tab.id, { type: 'seo-console/collect-dom' });
    } catch (e) {
      dom = { error: String(e) };
    }
    return { tabUrl: tab.url, tabId: tab.id, httpRec, dom };
  }, PORT);

  let pass = 0;
  let total = 0;
  const check = (n, ok) => { total++; pass += assert(n, ok); };

  const { httpRec, dom } = result;
  console.log('\n[webRequest capture]');
  check('http record exists', !!httpRec);
  check('final status 200', httpRec && httpRec.status === 200);
  check('final URL is /dest', httpRec && /\/dest$/.test(httpRec.finalUrl));
  check('X-Robots-Tag header captured', httpRec && /noindex/i.test(JSON.stringify(httpRec.responseHeaders)));
  // Redirect detection is robust via the Performance API fallback even when the
  // MV3 worker misses the webRequest onBeforeRedirect event on a cold start.
  check('redirect detected (Performance API)', dom && dom.navRedirectCount === 1);

  console.log('\n[content-script DOM collection]');
  check('dom collected (no error)', dom && !dom.error);
  check('title read', dom && dom.title === 'Test Page For SEO Console');
  check('description read', dom && dom.description === 'A short description for testing.');
  check('canonical read', dom && /\/final$/.test(dom.canonical || ''));
  check('lang read', dom && dom.lang === 'en');
  check('headings collected (3)', dom && dom.headings.length === 3);
  check('h1 present', dom && dom.headings.some((h) => h.level === 1));
  check('images collected (2)', dom && dom.images.length === 2);
  check('image missing alt detected', dom && dom.images.some((i) => !i.hasAltAttr));
  check('links collected (3)', dom && dom.links.length === 3);
  check('internal vs external', dom && dom.links.filter((l) => l.isInternal).length === 2 && dom.links.filter((l) => !l.isInternal).length === 1);
  check('og tag collected', dom && dom.social.openGraph['og:title'] === 'OG Title');
  check('json-ld collected', dom && dom.schema.length === 1 && dom.schema[0].type === 'Organization');
  check('navStatus via Performance API', dom && (dom.navStatus === 200 || dom.navStatus === null));
  check('word count > 0', dom && dom.wordCount > 0);

  console.log('\n[google tags]');
  check('gtags: GTM container detected', dom && Array.isArray(dom.gtags) && dom.gtags.some((t) => t.type === 'gtm' && t.id === 'GTM-TEST123'));
  check('gtags: GA4 measurement id detected', dom && dom.gtags.some((t) => t.type === 'ga4' && t.id === 'G-E2ETEST001'));
  check('gtags: Universal Analytics flagged deprecated', dom && dom.gtags.some((t) => t.type === 'ua' && t.deprecated === true));

  console.log('\n[core web vitals]');
  check('vitals object present', !!(dom && dom.vitals));
  check(
    'all 5 metrics keyed with rating',
    dom && ['lcp', 'cls', 'inp', 'fcp', 'ttfb'].every((k) => dom.vitals[k] && typeof dom.vitals[k].rating === 'string'),
  );
  check('CLS rated', dom && ['good', 'needs-improvement', 'poor'].includes(dom.vitals.cls.rating));
  check('TTFB is numeric', dom && typeof dom.vitals.ttfb.value === 'number');

  console.log('\n[technology signals]');
  check('tech signals collected', dom && dom.tech && Array.isArray(dom.tech.scripts));
  check('tech captured a script src', dom && dom.tech.scripts.some((s) => /jquery/.test(s)));
  check('tech captured head markup', dom && /og:image/.test(dom.tech.headHtml));

  // ── Phase 2: source snapshot, robots.txt, broken-link checker ──
  // Driven from a real extension page (chrome-extension://…/sidepanel.html),
  // which has full chrome.* access, so we exercise the true message paths.
  const extId = await sw.evaluate(() => chrome.runtime.id);
  const ext = await context.newPage();
  await ext.goto(`chrome-extension://${extId}/sidepanel.html`, { waitUntil: 'domcontentloaded' });
  await ext.waitForTimeout(300);

  const p2 = await ext.evaluate(
    async ({ tabId, port }) => {
      const source = await chrome.tabs.sendMessage(tabId, { type: 'seo-console/collect-source' });
      const robots = await chrome.tabs.sendMessage(tabId, { type: 'seo-console/fetch-robots' });
      const links = await new Promise((resolve) => {
        const got = {};
        const urls = [`http://localhost:${port}/dest`, `http://localhost:${port}/404`, `http://localhost:${port}/start`];
        const listener = (msg) => {
          if (!msg || msg.tabId !== tabId) return;
          if (msg.type === 'seo-console/link-result') got[msg.url] = { state: msg.state, status: msg.status };
          if (msg.type === 'seo-console/link-done') {
            chrome.runtime.onMessage.removeListener(listener);
            resolve(got);
          }
        };
        chrome.runtime.onMessage.addListener(listener);
        chrome.runtime.sendMessage({ type: 'seo-console/check-links', tabId, urls });
        setTimeout(() => {
          chrome.runtime.onMessage.removeListener(listener);
          resolve(got);
        }, 15000);
      });
      return { source, robots, links };
    },
    { tabId: result.tabId, port: PORT },
  );

  console.log('\n[source snapshot]');
  check('source fetched ok', p2.source && p2.source.ok === true);
  check('source title matches', p2.source && p2.source.title === 'Test Page For SEO Console');
  check('source links counted (3)', p2.source && p2.source.linkCount === 3);
  check('source canonical resolved', p2.source && /\/final$/.test(p2.source.canonical || ''));

  console.log('\n[robots.txt]');
  check('robots found', p2.robots && p2.robots.found === true);
  check('robots text has Sitemap', p2.robots && /Sitemap:/i.test(p2.robots.text));

  console.log('\n[broken-link checker]');
  const L = p2.links || {};
  check('200 link → ok', L[`http://localhost:${PORT}/dest`] && L[`http://localhost:${PORT}/dest`].state === 'ok');
  check('404 link → broken', L[`http://localhost:${PORT}/404`] && L[`http://localhost:${PORT}/404`].state === 'broken');
  check('302 link → redirect, with its own code', L[`http://localhost:${PORT}/start`] && L[`http://localhost:${PORT}/start`].state === 'redirect' && L[`http://localhost:${PORT}/start`].status === 302);

  // ── Phase 3: SPA navigation detection (MAIN-world history patch → event → bg) ──
  console.log('\n[SPA navigation detection]');
  await ext.evaluate((tabId) => {
    window.__urlChanges = [];
    chrome.runtime.onMessage.addListener((msg, sender) => {
      if (msg && msg.type === 'seo-console/url-changed' && sender.tab && sender.tab.id === tabId) {
        window.__urlChanges.push(msg.url);
      }
    });
  }, result.tabId);
  await page.evaluate(() => history.pushState({}, '', '/spa-route-xyz'));
  await page.waitForTimeout(700);
  const urlChanges = await ext.evaluate(() => window.__urlChanges || []);
  check('pushState → url-changed relayed to extension', urlChanges.some((u) => /spa-route-xyz/.test(u)));

  // ── v1.1: outline-headings toggle reaches the page ──
  console.log('\n[page tools]');
  await page.goto(`http://localhost:${PORT}/dest`, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  await ext.evaluate(({ tabId }) => chrome.tabs.sendMessage(tabId, { type: 'seo-console/outline-headings', on: true }), {
    tabId: result.tabId,
  });
  await page.waitForTimeout(300);
  const outlineOn = await page.evaluate(() => !!document.getElementById('seo-console-outline-headings'));
  check('outline headings injected', outlineOn === true);
  await ext.evaluate(({ tabId }) => chrome.tabs.sendMessage(tabId, { type: 'seo-console/outline-headings', on: false }), {
    tabId: result.tabId,
  });
  await page.waitForTimeout(300);
  const outlineOff = await page.evaluate(() => !document.getElementById('seo-console-outline-headings'));
  check('outline headings removed', outlineOff === true);

  const toggle = async (type, on) =>
    ext.evaluate(({ tabId, type, on }) => chrome.tabs.sendMessage(tabId, { type, on }), { tabId: result.tabId, type, on });

  await toggle('seo-console/outline-links', true);
  await page.waitForTimeout(250);
  check('outline links injected', await page.evaluate(() => !!document.getElementById('seo-console-outline-links')));
  await toggle('seo-console/outline-links', false);
  await page.waitForTimeout(250);
  check('outline links removed', await page.evaluate(() => !document.getElementById('seo-console-outline-links')));

  await toggle('seo-console/ruler', true);
  await page.waitForTimeout(250);
  check('ruler shown', await page.evaluate(() => !!document.getElementById('seo-console-ruler')));
  await toggle('seo-console/ruler', false);
  await page.waitForTimeout(250);
  check('ruler removed', await page.evaluate(() => !document.getElementById('seo-console-ruler')));

  await toggle('seo-console/inspector', true);
  await page.waitForTimeout(250);
  check('inspector overlay injected', await page.evaluate(() => {
    const host = document.getElementById('seo-console-inspector');
    return !!(host && host.shadowRoot && host.shadowRoot.querySelector('.card'));
  }));
  // Hover an element, then read the inspector card's selector text from the shadow root.
  const h1Box = await page.evaluate(() => {
    const el = document.querySelector('h1');
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
  });
  await page.mouse.move(h1Box.x, h1Box.y);
  await page.waitForTimeout(200);
  check('inspector reads hovered element', await page.evaluate(() => {
    const host = document.getElementById('seo-console-inspector');
    const sel = host && host.shadowRoot && host.shadowRoot.querySelector('.sel');
    return !!sel && /h1/i.test(sel.textContent || '');
  }));
  await toggle('seo-console/inspector', false);
  await page.waitForTimeout(200);
  check('inspector overlay removed', await page.evaluate(() => !document.getElementById('seo-console-inspector')));

  // ── Side panel UI, analysing the test page at the narrowest panel width ──
  console.log('\n[side panel]');
  const panel = await context.newPage();
  await panel.setViewportSize({ width: 360, height: 800 });
  await panel.addInitScript(({ id, url }) => {
    // As a tab the panel would analyse itself; point it at the test page.
    const real = chrome.tabs.query.bind(chrome.tabs);
    chrome.tabs.query = (q) => (q && q.active ? Promise.resolve([{ id, url, active: true }]) : real(q));
  }, { id: result.tabId, url: `http://localhost:${PORT}/dest` });
  await panel.goto(`chrome-extension://${extId}/sidepanel.html`, { waitUntil: 'domcontentloaded' });
  await panel.getByRole('tab').first().waitFor({ timeout: 8000 });
  const tabs = await panel.getByRole('tab').evaluateAll((els) =>
    els.map((e) => ({ text: e.textContent, right: e.getBoundingClientRect().right })),
  );
  check('four tabs', tabs.map((t) => t.text.replace(/\d+$/, '')).join() === 'Summary,Tags,Tech,Tools');
  check('every tab fits without scrolling', tabs.every((t) => t.right <= 360) && (await panel.evaluate(() => {
    const el = document.querySelector('[role=tablist]');
    return el.scrollWidth <= el.clientWidth;
  })));
  const summary = panel.getByRole('tabpanel');
  const sees = (loc) => loc.first().waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false);
  await sees(summary.getByText('Listed, but noindex'));
  await sees(summary.getByText(/^GPTBot blocked/));
  const text = (await summary.innerText()).replace(/\s+/g, ' ');
  const order = ['200', 'Title', 'Description', 'Meta robots', 'Canonical', 'Speed', 'Headings', 'robots.txt', 'Sitemap', 'Images', 'Links', 'Schema', 'Social', 'Languages', 'With JavaScript'];
  const at = order.map((w) => text.indexOf(w));
  check('Summary in the agreed order', at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])));
  check('starts with the status', /^200 localhost/.test(text));
  check('noindex from the HTTP header shows on Meta robots', /Meta robots from HTTP header noindex follow/.test(text));
  check('no X-Robots-Tag row', !/X-Robots-Tag/i.test(text));
  check('canonical in full, pointing elsewhere', text.includes(`Points to another page http://localhost:${PORT}/final`));
  check('outline without a click', text.includes('H4 Skipped level heading'));
  check('robots.txt verdict and rule', /robots\.txt Googlebot allowed Allow: \/ GPTBot blocked/.test(text));
  check('sitemap index followed, broken file counted', /Listed, but noindex 200 \/sitemap\.xml 3 URLs, 1 broken file/.test(text));
  check('images: missing alt', /Images 2 1 missing alt/.test(text));
  check('no language or script surprises', /Languages en, no hreflang/.test(text) && /With JavaScript Nothing important changes/.test(text));
  check('the name is not repeated under the Chrome panel bar', !(await panel.locator('header').innerText()).includes('SEO Console'));
  check('nothing wider than the panel', await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth));

  const section = (name) => panel.getByRole('button', { name, expanded: false });
  for (const [name, inside] of [
    [/^robots\.txt/, 'Rule that decides'],
    [/^Sitemap/, 'Listed in the index, but missing'],
    [/^Images/, 'no-alt.jpg'],
    [/^Links/, 'External blank'],
    [/^Schema/, 'Acme'],
    [/^Social/, 'og:title'],
    [/^With JavaScript/, 'Source HTML'],
  ]) {
    await section(name).click();
    check(`opens ${String(name).slice(2, -1).replace('\\', '')} in place`, await sees(panel.locator('.ui-expand.is-open').getByText(inside, { exact: false })));
  }
  check('the sitemap with this page is marked', await sees(panel.locator('#section-sitemap').getByText('This page', { exact: true })));
  await panel.getByRole('button', { name: 'Check for broken links' }).click();
  check('link check reports in the section', await sees(panel.getByText(/3 checked/)));
  await panel.getByRole('button', { name: /^Links/, expanded: true }).click();
  await panel.waitForTimeout(350);
  check('closing a section hides it', !(await panel.getByText('External blank').isVisible()));
  await panel.getByRole('button', { name: /^Links/, expanded: false }).click();
  check('link results survive closing', await sees(panel.getByText(/3 checked/)));

  console.log('\n[site: check]');
  const googleTabs = () => context.pages().filter((p) => p.url().startsWith('https://www.google.com/'));
  const pill = (name) => panel.getByRole('button', { name, exact: true });
  check('nothing is searched until asked', google.asked.length === 0 && (await sees(pill('Check index'))));

  await pill('Check index').click();
  check('captcha is reported, not mistaken for "not found"', await sees(pill('Verify')));
  await panel.waitForTimeout(300);
  check('the background tab is closed again', googleTabs().length === 0);
  await pill('Verify').click();
  check('Verify opens Google and lets you check again', await sees(pill('Check index')));
  await panel.waitForTimeout(500);
  check('that tab stays open for the person', googleTabs().length === 1);
  for (const p of googleTabs()) await p.close();
  await panel.bringToFront();

  google.mode = 'found';
  google.asked.length = 0;
  await pill('Check index').click();
  check('found, while the page says noindex', await sees(pill('Still indexed')));
  check('one search per click', google.asked.join() === `site:localhost:${PORT}/dest`);
  await pill('Still indexed').hover();
  check('the pill explains itself', await sees(panel.getByRole('tooltip')));

  const answer = (mode) => {
    google.mode = mode;
    return panel.evaluate(
      ([tabId, url]) => chrome.runtime.sendMessage({ type: 'seo-console/check-index', tabId, url }).then((r) => r.state),
      [result.tabId, `http://localhost:${PORT}/dest`],
    );
  };
  check('only deeper pages → missing', (await answer('deeper')) === 'missing');
  check('deeper pages with more to come → unsure', (await answer('many')) === 'unsure');
  check('no results → missing', (await answer('empty')) === 'missing');

  // The same page reached through a redirect.
  await page.goto(`http://localhost:${PORT}/start`, { waitUntil: 'load' });
  await panel.reload({ waitUntil: 'domcontentloaded' });
  check('redirect shown with its code', await sees(panel.getByText('redirects here')) && /302 http:\/\/localhost:\d+\/start redirects here/.test((await panel.getByRole('tabpanel').innerText()).replace(/\s+/g, ' ')));

  await panel.getByRole('tab', { name: /^Tags/ }).click();
  await panel.getByText('5 Google tags inside').waitFor({ timeout: 8000 }).catch(() => {});
  const nested = await panel.locator('section', { hasText: 'GTM-TEST123' }).locator('li').allInnerTexts();
  const line = (id) => (nested.find((t) => t.includes(id)) || '').replace(/\s+/g, ' ');
  check('GTM container lists what it wraps', nested.length === 5);
  check('id the container takes from the data layer', !!line('G-FROMPAGE01'));
  check('tag the runtime says GTM loaded', /Loaded/.test(line('G-RUNTIME001')));
  check('wrapped GA4 on this page', /Loaded|Hit sent/.test(line('G-E2ETEST001')) && nested[0].includes('G-E2ETEST001'));
  check('wrapped Google Ads not seen here', /Not on this page/.test(line('AW-825793576')));
  const loose = await panel.locator('section', { hasText: 'Not in a GTM container' }).innerText();
  check('tag outside GTM listed separately', /UA-99999-1/.test(loose) && !/G-E2ETEST001/.test(loose));

  const logos = [...fs.readFileSync(path.join(__dirname, '../lib/tech/logos.ts'), 'utf8').matchAll(/'([\w-]+\.(?:svg|png))'/g)].map((m) => m[1]);
  const unloadable = await panel.evaluate(async (files) => {
    const bad = [];
    for (const f of files) {
      const img = new Image();
      img.src = `/tech/${f}`;
      await img.decode().catch(() => bad.push(f));
    }
    return bad;
  }, logos);
  check(`every bundled logo loads${unloadable.length ? `: ${unloadable}` : ` (${logos.length})`}`, logos.length > 0 && !unloadable.length);
  await panel.close();

  // ── Responsive viewer: DNR strips X-Frame-Options / CSP so pages still frame ──
  console.log('\n[responsive viewer]');
  const rvExtId = new URL(sw.url()).host;
  const target = `http://localhost:${PORT}/xfo`;
  const rv = await context.newPage();
  await rv.goto(`chrome-extension://${rvExtId}/responsive.html?url=${encodeURIComponent(target)}`, { waitUntil: 'load' });
  await rv.waitForSelector('iframe', { timeout: 8000 }).catch(() => {});
  await rv.waitForTimeout(1800);
  const frameCount = await rv.evaluate(() => document.querySelectorAll('iframe').length);
  check('responsive renders default device frames', frameCount === 3);
  let framedText = null;
  for (const f of rv.frames()) {
    if (/\/xfo/.test(f.url())) {
      try {
        framedText = await f.evaluate(() => document.getElementById('xfo-marker')?.textContent || null);
      } catch {
        /* blocked frame — not evaluable */
      }
      if (framedText) break;
    }
  }
  check('frame loads despite X-Frame-Options: DENY', framedText === 'framed-ok');

  console.log(`\n${pass}/${total} checks passed`);

  await context.close();
  gserver.close();
  server.close();
  process.exit(pass === total ? 0 : 1);
})().catch((e) => {
  console.error('ERROR', e);
  server.close();
  process.exit(2);
});
