// Element inspector overlay (content script). When on, hovering the page
// highlights the element under the cursor and shows a floating card with its
// selector, box model, typography, colors and the CSS rules that match it —
// no DevTools needed. Click to pin (card becomes interactive); Esc or the
// card's × turns it off. Toggle from the Tools tab.

const HOST_ID = 'seo-console-inspector';
const ACCENT = '#2563eb';
const PAD_TINT = 'rgba(16,185,129,0.28)'; // padding region
const MARGIN_TINT = 'rgba(245,158,11,0.22)'; // margin region

let teardown: (() => void) | null = null;

/** Called by the content script when the user toggles the inspector off locally
 * (Esc / ×) so the side panel can reset its switch. */
export type InspectorEndHandler = () => void;
let onEnd: InspectorEndHandler | null = null;
export function onInspectorEnd(h: InspectorEndHandler): void {
  onEnd = h;
}

export function setInspector(on: boolean): void {
  if (!on) {
    teardown?.();
    teardown = null;
    return;
  }
  if (teardown) return;

  const host = document.createElement('div');
  host.id = HOST_ID;
  Object.assign(host.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483647',
    pointerEvents: 'none',
  } as Partial<CSSStyleDeclaration>);
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = TEMPLATE;
  (document.documentElement || document.body).appendChild(host);

  const marginBox = shadow.querySelector<HTMLElement>('.margin')!;
  const borderBox = shadow.querySelector<HTMLElement>('.border')!;
  const padBox = shadow.querySelector<HTMLElement>('.pad')!;
  const tag = shadow.querySelector<HTMLElement>('.tag')!;
  const card = shadow.querySelector<HTMLElement>('.card')!;

  let pinned = false;
  let current: Element | null = null;

  const paint = (el: Element) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const mt = f(cs.marginTop), mr = f(cs.marginRight), mb = f(cs.marginBottom), ml = f(cs.marginLeft);
    const pt = f(cs.paddingTop), pr = f(cs.paddingRight), pb = f(cs.paddingBottom), pl = f(cs.paddingLeft);
    const bt = f(cs.borderTopWidth), br = f(cs.borderRightWidth), bb = f(cs.borderBottomWidth), bl = f(cs.borderLeftWidth);

    place(marginBox, r.left - ml, r.top - mt, r.width + ml + mr, r.height + mt + mb);
    place(borderBox, r.left, r.top, r.width, r.height);
    place(padBox, r.left + bl, r.top + bt, r.width - bl - br, r.height - bt - bb);

    tag.textContent = `${selectorOf(el)}  ${Math.round(r.width)} × ${Math.round(r.height)}`;
    placeLabel(tag, r);

    card.innerHTML = renderCard(el, cs, r, { mt, mr, mb, ml, pt, pr, pb, pl });
  };

  const show = (on: boolean) => {
    for (const el of [marginBox, borderBox, padBox, tag]) el.style.display = on ? 'block' : 'none';
  };

  const onMove = (e: MouseEvent) => {
    if (pinned) return;
    const el = elementAt(e, shadow);
    if (!el || el === current) return;
    current = el;
    show(true);
    paint(el);
    placeCard(card, e.clientX, e.clientY);
  };

  const onClick = (e: MouseEvent) => {
    // Clicks inside the card (copy buttons, ×) are handled by the card itself.
    if (e.composedPath().includes(card)) return;
    e.preventDefault();
    e.stopPropagation();
    pinned = !pinned;
    card.style.pointerEvents = pinned ? 'auto' : 'none';
    card.dataset.pinned = pinned ? '1' : '';
    if (pinned && current) paint(current);
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      finish();
    }
  };

  const onCardClick = (e: MouseEvent) => {
    const t = (e.composedPath()[0] as HTMLElement) || null;
    if (!t) return;
    if (t.closest('.close')) {
      finish();
      return;
    }
    const copyEl = t.closest<HTMLElement>('[data-copy]');
    if (copyEl) {
      const val = copyEl.getAttribute('data-copy') || '';
      navigator.clipboard?.writeText(val).catch(() => {});
      const old = copyEl.textContent;
      copyEl.textContent = 'copied';
      setTimeout(() => {
        copyEl.textContent = old;
      }, 900);
    }
  };

  const onScroll = () => {
    if (current && !pinned) paint(current);
  };

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  card.addEventListener('click', onCardClick);
  window.addEventListener('scroll', onScroll, true);

  const finish = () => {
    teardown?.();
    teardown = null;
    onEnd?.();
  };

  teardown = () => {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', onScroll, true);
    host.remove();
  };
}

// ── rendering ────────────────────────────────────────────────────────────────

interface BoxModel {
  mt: number; mr: number; mb: number; ml: number;
  pt: number; pr: number; pb: number; pl: number;
}

function renderCard(el: Element, cs: CSSStyleDeclaration, r: DOMRect, bm: BoxModel): string {
  const sel = selectorOf(el);
  const color = cs.color;
  const bg = firstPaintedBg(el);
  const font = `${cs.fontSize} / ${cs.lineHeight} · ${cs.fontWeight}`;
  const family = shortFamily(cs.fontFamily);
  const rules = matchedRules(el);

  return `
    <div class="hd">
      <span class="sel" title="${esc(sel)}">${esc(sel)}</span>
      <span class="btn" data-copy="${esc(sel)}">copy</span>
      <span class="close" title="Close (Esc)">✕</span>
    </div>
    <div class="grid">
      ${swatchRow('color', color)}
      ${swatchRow('background', bg)}
      <div class="row"><span class="k">font</span><span class="v">${esc(font)}</span></div>
      <div class="row"><span class="k">family</span><span class="v">${esc(family)}</span></div>
      <div class="row"><span class="k">size</span><span class="v">${Math.round(r.width)} × ${Math.round(r.height)} px</span></div>
      <div class="row"><span class="k">padding</span><span class="v">${quad(bm.pt, bm.pr, bm.pb, bm.pl)}</span></div>
      <div class="row"><span class="k">margin</span><span class="v">${quad(bm.mt, bm.mr, bm.mb, bm.ml)}</span></div>
    </div>
    ${rules.length ? `<div class="rules-h">Matched CSS<span class="btn" data-copy="${esc(rules.map((x) => x.css).join('\n\n'))}">copy all</span></div>` : ''}
    <div class="rules">
      ${rules
        .map(
          (rule) => `<div class="rule">
            ${rule.media ? `<div class="media">@media ${esc(rule.media)}</div>` : ''}
            <div class="selrow"><span class="rsel">${esc(rule.selector)}</span><span class="src">${esc(rule.source)}</span></div>
            <pre class="decl">${esc(rule.body)}</pre>
          </div>`,
        )
        .join('')}
    </div>`;
}

function swatchRow(label: string, value: string): string {
  return `<div class="row"><span class="k">${label}</span><span class="v"><i class="sw" style="background:${esc(value)}"></i><span data-copy="${esc(value)}" class="mono">${esc(value)}</span></span></div>`;
}

interface Matched {
  selector: string;
  media: string | null;
  body: string;
  css: string;
  source: string;
}

/** CSS rules in the document's stylesheets whose selector matches `el`. */
function matchedRules(el: Element): Matched[] {
  const out: Matched[] = [];
  const sheets = Array.from(document.styleSheets);
  for (const sheet of sheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // cross-origin stylesheet — not readable
    }
    const src = sheetName(sheet);
    walkRules(rules, null, el, src, out);
    if (out.length >= 12) break;
  }
  return out.slice(0, 12);
}

function walkRules(rules: CSSRuleList, media: string | null, el: Element, src: string, out: Matched[]): void {
  for (const rule of Array.from(rules)) {
    if (out.length >= 12) return;
    if (rule instanceof CSSMediaRule) {
      walkRules(rule.cssRules, rule.conditionText, el, src, out);
    } else if (rule instanceof CSSStyleRule) {
      if (safeMatches(el, rule.selectorText)) {
        const body = declBody(rule.style);
        out.push({
          selector: rule.selectorText,
          media,
          body,
          css: `${media ? `@media ${media} {\n` : ''}${rule.selectorText} {\n${body}\n}${media ? '\n}' : ''}`,
          source: src,
        });
      }
    }
  }
}

function safeMatches(el: Element, selector: string): boolean {
  // Strip pseudo-elements/classes that break matches() or never match on hover.
  const cleaned = selector
    .split(',')
    .map((s) => s.replace(/::?[a-z-]+(\([^)]*\))?/gi, '').trim())
    .filter(Boolean);
  for (const s of cleaned) {
    try {
      if (s && el.matches(s)) return true;
    } catch {
      /* invalid selector for matches() */
    }
  }
  return false;
}

function declBody(style: CSSStyleDeclaration): string {
  const lines: string[] = [];
  for (let i = 0; i < style.length && i < 24; i++) {
    const prop = style.item(i);
    lines.push(`  ${prop}: ${style.getPropertyValue(prop).trim()};`);
  }
  return lines.join('\n');
}

// ── element / geometry helpers ───────────────────────────────────────────────

function elementAt(e: MouseEvent, shadow: ShadowRoot): Element | null {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (!el) return null;
  if (el.getRootNode() === shadow) return null; // our own overlay
  if ((el as HTMLElement).id === HOST_ID) return null;
  return el;
}

function selectorOf(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const id = (el as HTMLElement).id ? `#${cssEscape((el as HTMLElement).id)}` : '';
  const cls = Array.from(el.classList)
    .slice(0, 3)
    .map((c) => `.${cssEscape(c)}`)
    .join('');
  return `${tag}${id}${cls}`;
}

function firstPaintedBg(el: Element | null): string {
  let node: Element | null = el;
  while (node) {
    const bg = getComputedStyle(node).backgroundColor;
    if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
    node = node.parentElement;
  }
  return 'rgba(0, 0, 0, 0)';
}

function place(box: HTMLElement, x: number, y: number, w: number, h: number): void {
  Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${Math.max(0, w)}px`, height: `${Math.max(0, h)}px` });
}

function placeLabel(label: HTMLElement, r: DOMRect): void {
  const top = r.top > 24 ? r.top - 22 : r.bottom + 4;
  Object.assign(label.style, { left: `${Math.max(2, r.left)}px`, top: `${top}px` });
}

function placeCard(card: HTMLElement, x: number, y: number): void {
  const w = 340;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = x + 16 + w > vw ? Math.max(8, x - w - 16) : x + 16;
  const top = Math.min(y + 16, vh - 40);
  Object.assign(card.style, { left: `${left}px`, top: `${top}px`, maxHeight: `${vh - top - 12}px` });
}

// ── formatting ────────────────────────────────────────────────────────────────

function quad(t: number, r: number, b: number, l: number): string {
  if (t === r && r === b && b === l) return `${t}px`;
  return `${t} ${r} ${b} ${l}px`;
}
function shortFamily(f: string): string {
  return f.split(',')[0]!.replace(/["']/g, '').trim();
}
function sheetName(sheet: CSSStyleSheet): string {
  if (sheet.href) {
    try {
      const u = new URL(sheet.href);
      return u.pathname.split('/').pop() || u.hostname;
    } catch {
      return 'stylesheet';
    }
  }
  return '<style>';
}
function f(v: string): number {
  return Math.round(parseFloat(v) || 0);
}
function cssEscape(s: string): string {
  return (window.CSS && CSS.escape ? CSS.escape(s) : s.replace(/[^a-zA-Z0-9_-]/g, '\\$&'));
}
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const TEMPLATE = `
<style>
  :host { all: initial; }
  .margin, .border, .pad { position: fixed; display: none; pointer-events: none; box-sizing: border-box; }
  .margin { background: ${MARGIN_TINT}; }
  .border { outline: 2px solid ${ACCENT}; background: rgba(37,99,235,0.08); }
  .pad { background: ${PAD_TINT}; }
  .tag {
    position: fixed; display: none; pointer-events: none;
    padding: 2px 7px; border-radius: 5px; background: ${ACCENT}; color: #fff;
    font: 600 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; white-space: nowrap; z-index: 2;
  }
  .card {
    position: fixed; display: block; pointer-events: none; width: 340px; overflow: auto;
    background: #0d1117; color: #e6edf3; border: 1px solid #30363d; border-radius: 10px;
    box-shadow: 0 10px 30px rgba(0,0,0,.45); font: 12px/1.5 ui-sans-serif, system-ui, sans-serif; z-index: 3;
  }
  .card[data-pinned="1"] { outline: 2px solid ${ACCENT}; }
  .hd { display: flex; align-items: center; gap: 8px; padding: 9px 10px; border-bottom: 1px solid #21262d; position: sticky; top: 0; background: #0d1117; }
  .sel { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #7ee787; font: 600 12px/1.4 ui-monospace, monospace; }
  .btn { cursor: pointer; font-size: 10px; padding: 2px 6px; border-radius: 4px; background: #21262d; color: #9da7b3; }
  .btn:hover { background: #30363d; color: #fff; }
  .close { cursor: pointer; color: #7d8590; font-size: 12px; padding: 0 2px; }
  .close:hover { color: #fff; }
  .grid { padding: 8px 10px; display: grid; gap: 4px; }
  .row { display: flex; gap: 8px; align-items: center; }
  .k { width: 78px; flex-shrink: 0; color: #7d8590; }
  .v { min-width: 0; display: flex; align-items: center; gap: 6px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mono { font: 11px/1.4 ui-monospace, monospace; cursor: copy; }
  .mono:hover { color: #fff; text-decoration: underline; }
  .sw { width: 12px; height: 12px; border-radius: 3px; border: 1px solid rgba(255,255,255,.25); flex-shrink: 0; display: inline-block; }
  .rules-h { display: flex; align-items: center; justify-content: space-between; padding: 7px 10px 3px; color: #7d8590; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
  .rules { padding: 0 10px 10px; display: grid; gap: 8px; }
  .rule { border: 1px solid #21262d; border-radius: 6px; overflow: hidden; }
  .media { padding: 3px 8px; background: #161b22; color: #d2a8ff; font: 600 10px/1.5 ui-monospace, monospace; }
  .selrow { display: flex; justify-content: space-between; gap: 8px; padding: 4px 8px; background: #11161d; }
  .rsel { color: #79c0ff; font: 11px/1.4 ui-monospace, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .src { color: #6e7681; font: 10px/1.4 ui-monospace, monospace; flex-shrink: 0; }
  .decl { margin: 0; padding: 6px 8px; color: #c9d1d9; font: 11px/1.5 ui-monospace, monospace; white-space: pre-wrap; word-break: break-word; }
</style>
<div class="margin"></div>
<div class="pad"></div>
<div class="border"></div>
<div class="tag"></div>
<div class="card"></div>
`;
