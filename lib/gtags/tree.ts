import type { ContainerResult, GoogleTag, PageTags, TagRef } from './types';
import { compareTags, tagKey } from './detect';

export interface TagNode extends TagRef {
  /** The same tag as seen on the page; null = only set up in the container. */
  onPage: GoogleTag | null;
}

export interface ContainerNode {
  tag: GoogleTag;
  /** undefined while the container file is still being read. */
  result: ContainerResult | undefined;
  children: TagNode[];
}

export interface TagTree {
  containers: ContainerNode[];
  /** Tags on the page that no container is known to hold. */
  unwrapped: GoogleTag[];
  /** Tags on this page that would run more than once. */
  repeated: { id: string; containers: string[]; direct: boolean }[];
}

/**
 * Nest the page's tags under the GTM containers that wrap them. Two sources: the
 * container's published file, and Google's runtime record of which container
 * loaded a tag (which also covers ids a container works out on the page).
 */
export function buildTagTree({ tags, parents }: PageTags, results: Record<string, ContainerResult>): TagTree {
  const onPage = new Map(tags.map((t) => [tagKey(t), t]));
  const owners = new Map<string, string[]>();

  const containers = tags
    .filter((t) => t.type === 'gtm')
    .map((tag): ContainerNode => {
      const result = results[tag.id];
      const refs = new Map<string, TagRef>();
      if (result?.ok) for (const r of result.tags) refs.set(tagKey(r), r);
      for (const t of tags) if (t.type !== 'gtm' && loadedBy(t.id, parents) === tag.id) refs.set(tagKey(t), t);

      const children = [...refs.values()]
        .map(({ type, id }): TagNode => ({ type, id, onPage: onPage.get(tagKey({ type, id })) ?? null }))
        // What runs on this page first, then by product.
        .sort((a, b) => Number(!!b.onPage) - Number(!!a.onPage) || compareTags(a, b));
      for (const c of children) owners.set(tagKey(c), [...(owners.get(tagKey(c)) ?? []), tag.id]);
      return { tag, result, children };
    });

  return {
    containers,
    unwrapped: tags.filter((t) => t.type !== 'gtm' && !owners.has(tagKey(t))),
    repeated: tags
      .filter((t) => t.type !== 'gtm' && !t.deprecated)
      .map((t) => ({ id: t.id, containers: owners.get(tagKey(t)) ?? [], direct: !!t.direct }))
      .filter((r) => r.containers.length + Number(r.direct) > 1),
  };
}

/** The GTM container at the top of a tag's load chain (a tag can load further tags). */
function loadedBy(id: string, parents: Record<string, string>): string | null {
  const seen = new Set<string>();
  for (let cur = parents[id]; cur && !seen.has(cur); cur = parents[cur]) {
    if (cur.startsWith('GTM-')) return cur;
    seen.add(cur);
  }
  return null;
}
