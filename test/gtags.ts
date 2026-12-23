import { detectGoogleTags } from '../lib/gtags/detect';
import type { GoogleTagSignals } from '../lib/gtags/types';

let pass = 0;
let total = 0;
function check(name: string, ok: boolean) {
  total++;
  if (ok) pass++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'}  ${name}`);
}

console.log('\n[google tags]');

const sig: GoogleTagSignals = {
  scriptSrcs: [
    'https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234',
    'https://www.googletagmanager.com/gtag/js?id=G-ABCDE12345',
    'https://cdn.example.com/app.js',
  ],
  inlineScripts: [
    "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-ABCDE12345');gtag('config','AW-998877665');",
    "(function(i,s,o,g,r,a,m){i['GoogleAnalyticsObject']=r;})(window,document,'script');ga('create','UA-12345-6','auto');ga('send','pageview');",
    "gtag('config','DC-1234567');",
  ],
  frameSrcs: ['https://www.googletagmanager.com/ns.html?id=GTM-ABC1234'],
};

const tags = detectGoogleTags(sig);
const byType = (t: string) => tags.filter((x) => x.type === t);
const find = (id: string) => tags.find((x) => x.id === id);

check('detects GTM container', !!find('GTM-ABC1234') && find('GTM-ABC1234')!.type === 'gtm');
check('detects GA4 measurement id', !!find('G-ABCDE12345') && find('G-ABCDE12345')!.type === 'ga4');
check('detects Google Ads id', !!find('AW-998877665') && find('AW-998877665')!.type === 'ads');
check('detects Universal Analytics id', !!find('UA-12345-6') && find('UA-12345-6')!.type === 'ua');
check('flags UA as deprecated', !!find('UA-12345-6')?.deprecated);
check('detects Floodlight id', !!find('DC-1234567') && find('DC-1234567')!.type === 'floodlight');
check('GA4 via script src (not inline)', find('G-ABCDE12345')!.via === 'script');
check('GTM via noscript/script evidence', find('GTM-ABC1234')!.via !== 'inline');
check('Ads only inline → via inline', find('AW-998877665')!.via === 'inline');
check('dedupes repeated ids', byType('ga4').length === 1);
check('GTM sorted before GA4', tags.findIndex((t) => t.type === 'gtm') < tags.findIndex((t) => t.type === 'ga4'));

// Negative: no false positives on unrelated strings.
const clean = detectGoogleTags({
  scriptSrcs: ['https://cdn.example.com/g-2-grid.js', 'https://x/aw-snap.js'],
  inlineScripts: ['const UA = "UA-not-an-id"; const g = "G-短";'],
  frameSrcs: [],
});
check('no false positives on unrelated text', clean.length === 0);

console.log(`\n${pass}/${total} checks passed`);
if (pass !== total) throw new Error(`${total - pass} check(s) failed`);
