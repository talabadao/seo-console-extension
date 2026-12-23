import { detectGoogleTags, tagFromHit } from '../lib/gtags/detect';
import { parseContainer, tagFromValue } from '../lib/gtags/container';
import { buildTagTree } from '../lib/gtags/tree';
import type { GoogleTagSignals } from '../lib/gtags/types';

let pass = 0;
let total = 0;
function check(name: string, ok: boolean) {
  total++;
  if (ok) pass++;
  console.log(`${ok ? '  ✓' : '  ✗ FAIL'}  ${name}`);
}

console.log('\n[google tags: page evidence]');

const sig: GoogleTagSignals = {
  scriptSrcs: [
    'https://www.googletagmanager.com/gtm.js?id=GTM-ABC1234',
    'https://www.googletagmanager.com/gtag/js?id=G-ABCDE12345',
    'https://cdn.example.com/app.js',
  ],
  inlineScripts: [
    "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','G-ABCDE12345');gtag('config','AW-998877665');",
    "ga('create','UA-12345-6','auto');ga('send','pageview');",
    "gtag('config','DC-1234567');gtag('config','GT-ABC123X');",
  ],
  frameSrcs: ['https://www.googletagmanager.com/ns.html?id=GTM-ABC1234'],
  requestUrls: [
    'https://region1.google-analytics.com/g/collect?v=2&tid=G-ABCDE12345&gtm=45he',
    'https://www.google.com/pagead/1p-user-list/112233445/?random=1',
  ],
};
const tags = detectGoogleTags(sig);
const find = (id: string) => tags.find((x) => x.id === id);

check('detects a GTM container with its script URL', find('GTM-ABC1234')?.type === 'gtm' && !!find('GTM-ABC1234')?.src?.includes('gtm.js'));
check('detects a Google tag (GT-)', find('GT-ABC123X')?.type === 'gt');
check('detects Google Ads from inline config', find('AW-998877665')?.via === 'inline');
check('detects Google Ads from a request alone', find('AW-112233445')?.via === 'hit');
check('a hit outranks the script tag', find('G-ABCDE12345')?.via === 'hit');
check('detects Floodlight', find('DC-1234567')?.type === 'floodlight');
check('flags UA as retired', find('UA-12345-6')?.deprecated === true);
check('lists each id once', new Set(tags.map((t) => t.id)).size === tags.length);
check(
  'ignores look-alike text',
  detectGoogleTags({
    scriptSrcs: ['https://cdn.example.com/g-2-grid.js', 'https://x.test/aw-snap.js'],
    inlineScripts: ['gtag; const a = "UA-not-an-id", b = "G-RECAPTCHA";'],
    frameSrcs: [],
    requestUrls: ['https://example.com/pagead/conversion/123456789/', 'not a url'],
  }).length === 0,
);

console.log('\n[google tags: requests]');
const hit = (u: string) => tagFromHit(u)?.id ?? null;
check('GA4 through a first-party server', hit('https://sgtm.shop.test/g/collect?v=2&tid=G-ABCDE12345') === 'G-ABCDE12345');
check('Ads remarketing', hit('https://googleads.g.doubleclick.net/pagead/viewthroughconversion/825793576/?x=1') === 'AW-825793576');
check('Ads conversion', hit('https://www.googleadservices.com/pagead/conversion/825793576/?label=a') === 'AW-825793576');
check('Floodlight', hit('https://12345678.fls.doubleclick.net/activityi;src=12345678;type=a;cat=b') === 'DC-12345678');
check('unrelated request', hit('https://www.google.com/search?q=G-ABCDE12345') === null);

console.log('\n[google tags: container file]');
const js = String.raw`// Copyright 2012 Google Inc. All rights reserved.
(function(){
var data = {
"resource": {
  "version":"12",
  "macros":[{"function":"__e"},{"function":"__c","vtp_value":"G-VIAMACRO01"},{"function":"__c","vtp_value":"825793576"},
    {"function":"__smm","vtp_setDefaultValue":true,"vtp_input":["macro",0],"vtp_defaultValue":"G-LOOKUPDEF1","vtp_map":["list",["map","key","a.test","value","G-LOOKUPAAA1"]]},
    {"function":"__c","vtp_value":"G-UNUSED0001"},
    {"function":"__v","vtp_name":["macro",5]},{"function":"__v","vtp_name":"ga4_id"},{"function":"__v","vtp_name":"ads_id"}],
  "tags":[
    {"function":"__googtag","vtp_tagId":"G-LITERAL001","tag_id":1},
    {"function":"__gaawe","vtp_measurementIdOverride":["macro",1],"tag_id":2},
    {"function":"__googtag","vtp_tagId":["macro",3],"tag_id":3},
    {"function":"__awct","vtp_conversionId":["macro",2],"vtp_conversionLabel":"abc","tag_id":4},
    {"function":"__sp","vtp_conversionId":"397045584","tag_id":5},
    {"function":"__fls","vtp_advertiserId":"1234567","tag_id":6},
    {"function":"__html","vtp_html":"\x3Cscript\x3Egtag(\"config\",\"AW-555666777\"); var a = '}';\x3C\/script\x3E","tag_id":7},
    {"function":"__cvt_1","vtp_x":["macro",5],"vtp_amount":123456789,"tag_id":8},
    {"function":"__googtag","vtp_tagId":["macro",6]},{"function":"__sp","vtp_conversionId":["macro",7]},
    {"function":"__paused","vtp_originalTagType":"ua","tag_id":9}],
  "predicates":[],"rules":[]
},
"runtime":[]
};
var ctid = "GTM-SELF123"; var other = "G-ENGINECODE";
})();`;
const c = parseContainer(js, 'GTM-SELF123');
const has = (id: string) => c.tags.some((t) => t.id === id);
check('reads the embedded configuration', c.parsed);
check('literal GA4 id', has('G-LITERAL001'));
check('GA4 id held in a variable', has('G-VIAMACRO01'));
check('every GA4 id in a lookup table', has('G-LOOKUPAAA1') && has('G-LOOKUPDEF1'));
check('Ads id stored without its AW- prefix', has('AW-397045584') && has('AW-825793576'));
check('Floodlight id stored without its DC- prefix', has('DC-1234567'));
check('id inside a custom HTML tag', has('AW-555666777'));
check('skips variables no tag uses, engine code and other numbers', c.tags.length === 8);
check('counts every tag', c.total === 11);
check('reports ids taken from the data layer by name', c.variables.map((v) => `${v.name}/${v.prefix ?? ''}`).sort().join() === 'ads_id/AW,ga4_id/');
check('completes a value read from the page', tagFromValue('825793576', 'AW')?.id === 'AW-825793576' && tagFromValue('G-LY9YNQ89RQ')?.id === 'G-LY9YNQ89RQ' && tagFromValue('12345678') === null);
const broken = parseContainer('var data = {"resource": {"tags": [oops]}}; "G-FALLBACK01"', 'GTM-SELF123');
check('unreadable format falls back to a text search and says so', !broken.parsed && broken.tags[0]?.id === 'G-FALLBACK01');

console.log('\n[google tags: tree]');
const page = detectGoogleTags({
  scriptSrcs: ['https://www.googletagmanager.com/gtm.js?id=GTM-AAAAAA', 'https://www.googletagmanager.com/gtm.js?id=GTM-BBBBBB', 'https://www.googletagmanager.com/gtag/js?id=G-SHARED0001&cx=c&gtm=4e6cg1', 'https://www.googletagmanager.com/gtag/js?id=G-DIRECT0001'],
  inlineScripts: [],
  frameSrcs: [],
  requestUrls: [],
});
const ok = { ok: true as const, parsed: true, variables: [], total: 9 };
const tree = buildTagTree({ tags: page, parents: {} }, {
  'GTM-AAAAAA': { ...ok, tags: [{ type: 'ga4', id: 'G-IDLE000001' }, { type: 'ga4', id: 'G-SHARED0001' }, { type: 'ads', id: 'AW-1234567' }] },
  'GTM-BBBBBB': { ...ok, tags: [{ type: 'ga4', id: 'G-SHARED0001' }] },
});
check('nests tags under the container that declares them', tree.containers[0]!.children.length === 3 && tree.containers[1]!.children.length === 1);
check('what runs on this page comes first', tree.containers[0]!.children[0]!.id === 'G-SHARED0001');
check('declared but unseen tags are marked', tree.containers[0]!.children.filter((n) => !n.onPage).length === 2);
check('tags outside every container are separate', tree.unwrapped.map((t) => t.id).join() === 'G-DIRECT0001');
check('a tag active in two containers is reported', tree.repeated.length === 1 && tree.repeated[0]!.containers.length === 2 && !tree.repeated[0]!.direct);
check(
  'an unreadable container claims nothing',
  buildTagTree({ tags: page, parents: {} }, { 'GTM-AAAAAA': { ok: false, error: 'HTTP 404' } }).unwrapped.length === 2,
);
const live = buildTagTree({ tags: page, parents: { 'G-DIRECT0001': 'G-SHARED0001', 'G-SHARED0001': 'GTM-AAAAAA', 'G-X': 'G-X' } }, {});
check('the runtime record nests tags, through a tag that loaded another', live.containers[0]!.children.length === 2 && live.unwrapped.length === 0);
check('a tag in GTM and also in the page code is reported', live.repeated.map((r) => r.id).join() === 'G-DIRECT0001' && live.repeated[0]!.direct);

console.log(`\n${pass}/${total} checks passed`);
if (pass !== total) throw new Error(`${total - pass} check(s) failed`);
