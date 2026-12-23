// Turns JSON-LD into short, readable property rows.

type Node = Record<string, unknown>;
export interface SchemaView {
  type: string;
  rows: { key: string; value: string }[];
  /** Breadcrumb names in order, when this is a BreadcrumbList. */
  trail: string[] | null;
  raw: unknown;
}

const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');

/** One entry per thing described: an @graph is opened up into its nodes. */
export function schemaViews(raw: unknown): SchemaView[] {
  if (Array.isArray(raw)) return raw.flatMap(schemaViews);
  if (!isNode(raw)) return [];
  const graph = raw['@graph'];
  if (Array.isArray(graph) && !raw['@type']) return graph.flatMap(schemaViews);
  const type = typeOf(raw);
  return [
    {
      type,
      rows: Object.entries(raw)
        .filter(([k]) => k !== '@context' && k !== '@type')
        .map(([key, v]) => ({ key, value: describe(v) }))
        .filter((r) => r.value),
      trail: type === 'BreadcrumbList' ? trail(raw) : null,
      raw,
    },
  ];
}

function typeOf(n: Node): string {
  const t = n['@type'];
  return (Array.isArray(t) ? t.map(str).filter(Boolean).join(', ') : str(t)).replace(/https?:\/\/schema\.org\//g, '') || 'No type';
}

function trail(n: Node): string[] | null {
  const items = n.itemListElement;
  if (!Array.isArray(items)) return null;
  const names = items
    .filter(isNode)
    .sort((a, b) => Number(a.position ?? 0) - Number(b.position ?? 0))
    .map((i) => str(i.name) || (isNode(i.item) ? str(i.item.name) || str(i.item['@id']) : str(i.item)));
  return names.length && names.every(Boolean) ? names : null;
}

/** A value in one line. */
export function describe(v: unknown): string {
  if (Array.isArray(v)) {
    const all = v.map(describe).filter(Boolean);
    const shown = all.slice(0, 3).join(', ');
    return all.length > 3 ? `${shown} and ${all.length - 3} more` : shown;
  }
  if (!isNode(v)) return str(v);
  const type = typeOf(v);
  if (/Rating$/.test(type) && str(v.ratingValue)) {
    const n = str(v.reviewCount) || str(v.ratingCount);
    return n ? `${str(v.ratingValue)} from ${n} ${v.reviewCount != null ? 'reviews' : 'ratings'}` : str(v.ratingValue);
  }
  if (type === 'PostalAddress') {
    const parts = [v.streetAddress, v.addressLocality, v.addressRegion, v.postalCode, v.addressCountry];
    return parts.map(describe).filter(Boolean).join(', ');
  }
  if (type === 'GeoCoordinates') return [v.latitude, v.longitude].map(str).filter(Boolean).join(', ');
  if (/Offer$/.test(type) && (v.price ?? v.lowPrice) != null) {
    return [str(v.price ?? v.lowPrice), str(v.priceCurrency)].filter(Boolean).join(' ');
  }
  const own = str(v.name) || str(v.headline) || str(v.url) || str(v.contentUrl) || str(v['@id']) || str(v['@value']);
  if (own) return own;
  const inner = Object.entries(v)
    .filter(([k]) => !k.startsWith('@'))
    .map(([, x]) => (isNode(x) || Array.isArray(x) ? '' : str(x)))
    .filter(Boolean);
  return inner.slice(0, 3).join(', ') || (type === 'No type' ? '' : type);
}
