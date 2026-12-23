import type { ContainerResult, TagRef, TagVariable } from './types';
import { compareTags, idsInText, tagKey } from './detect';

// Reads a published container (gtm.js) to learn which Google tags it holds.
//
// The file embeds its configuration as an object literal:
//   var data = { "resource": { "macros": [...], "tags": [...], ... }, ... }
// Tags refer to variables as ["macro", n]. Google Ads and Floodlight tags store
// the bare number (vtp_conversionId "825793576"), without the AW- / DC- prefix,
// so searching the text for AW- misses most of them. A tag can also take its id
// from the page (a data layer variable); those are returned by name, to be
// looked up on the live page.

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Entry = { [k: string]: Json };

/** Fields that hold a tag id; the prefixed ones store only its number. */
const ID_FIELDS: { key: string; prefix?: 'AW' | 'DC' }[] = [
  { key: 'vtp_tagId' },
  { key: 'vtp_measurementId' },
  { key: 'vtp_measurementIdOverride' },
  { key: 'vtp_trackingId' },
  { key: 'vtp_conversionId', prefix: 'AW' },
  { key: 'vtp_advertiserId', prefix: 'DC' },
];

/** Turn an id field's value into a tag, adding the prefix number-only fields leave out. */
export function tagFromValue(value: string, prefix?: 'AW' | 'DC'): TagRef | null {
  const bare = /^\s*(\d{5,14})\s*$/.exec(value);
  if (bare) return prefix ? { type: prefix === 'AW' ? 'ads' : 'floodlight', id: `${prefix}-${bare[1]}` } : null;
  return idsInText(value)[0] ?? null;
}

export function parseContainer(js: string, selfId: string): Extract<ContainerResult, { ok: true }> {
  const resource = readResource(js);
  const found = new Map<string, TagRef>();
  const add = (ref: TagRef) => {
    if (ref.id !== selfId) found.set(tagKey(ref), ref);
  };

  if (!resource) {
    idsInText(js).forEach(add);
    return { ok: true, parsed: false, tags: [...found.values()].sort(compareTags), variables: [], total: 0 };
  }

  const macros = asEntries(resource.macros);
  const tags = asEntries(resource.tags);
  const variables = new Map<string, TagVariable>();
  for (const tag of tags) {
    for (const text of reachableStrings(tag, macros)) idsInText(text).forEach(add);
    for (const { key, prefix } of ID_FIELDS) {
      if (!(key in tag)) continue;
      for (const text of reachableStrings(tag[key]!, macros)) {
        const ref = tagFromValue(text, prefix);
        if (ref) add(ref);
      }
      for (const name of dataLayerNames(tag[key]!, macros)) variables.set(`${name}|${prefix ?? ''}`, { name, prefix });
    }
  }
  return {
    ok: true,
    parsed: true,
    tags: [...found.values()].sort(compareTags),
    variables: [...variables.values()],
    total: tags.length,
  };
}

/** Data layer variables an id field reads, directly or through other variables. */
function dataLayerNames(value: Json, macros: Entry[]): string[] {
  const names: string[] = [];
  walk(value, macros, (v) => {
    if (typeof v === 'object' && !Array.isArray(v) && v.function === '__v' && typeof v.vtp_name === 'string') names.push(v.vtp_name);
  });
  return names;
}

/** All strings in a value, following ["macro", n] references into the variables. */
function reachableStrings(value: Json, macros: Entry[]): string[] {
  const out: string[] = [];
  walk(value, macros, (v) => {
    if (typeof v === 'string') out.push(v);
    else if (typeof v === 'number') out.push(String(v));
  });
  return out;
}

function walk(value: Json, macros: Entry[], visit: (v: Exclude<Json, null>) => void, seen: ReadonlySet<number> = new Set()): void {
  if (value === null) return;
  if (Array.isArray(value) && value[0] === 'macro' && typeof value[1] === 'number') {
    const n = value[1];
    if (!seen.has(n) && macros[n]) walk(macros[n]!, macros, visit, new Set(seen).add(n));
    return;
  }
  visit(value);
  if (typeof value === 'object') for (const v of Object.values(value)) walk(v, macros, visit, seen);
}

function asEntries(v: Json | undefined): Entry[] {
  return Array.isArray(v) ? v.filter((e): e is Entry => !!e && typeof e === 'object' && !Array.isArray(e)) : [];
}

function readResource(js: string): Entry | null {
  const at = /"resource"\s*:\s*\{/.exec(js);
  if (!at) return null;
  const start = at.index + at[0].length - 1;
  let depth = 0;
  let inString = false;
  for (let i = start; i < js.length; i++) {
    const c = js[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        // The literal is JSON apart from JavaScript-only string escapes.
        const json = js.slice(start, i + 1).replace(/\\(?:x([0-9a-fA-F]{2})|([\s\S]))/g, (all, hex, ch) =>
          hex ? `\\u00${hex}` : ch === "'" ? "'" : ch === 'v' ? '\\u000b' : ch === '0' ? '\\u0000' : all,
        );
        return JSON.parse(json) as Entry;
      } catch {
        return null;
      }
    }
  }
  return null;
}
