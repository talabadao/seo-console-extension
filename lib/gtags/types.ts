// Google tag detection (Tag Assistant-style): which Google tags fire on the page.

export type GoogleTagType = 'gtm' | 'ga4' | 'ua' | 'ads' | 'floodlight';

export type GoogleTagVia = 'script' | 'noscript' | 'inline';

export interface GoogleTag {
  /** Canonical family. */
  type: GoogleTagType;
  /** The tag id, normalised (e.g. GTM-ABC123, G-XXXX, UA-123-4, AW-123, DC-123). */
  id: string;
  /** How it was found on the page. */
  via: GoogleTagVia;
  /** True for retired products (Universal Analytics). */
  deprecated?: boolean;
}

/** Raw page signals the detector reads (kept DOM-free so it is unit-testable). */
export interface GoogleTagSignals {
  /** External script srcs (live DOM, so GTM-injected tags are included). */
  scriptSrcs: string[];
  /** Inline <script> text content. */
  inlineScripts: string[];
  /** <iframe>/<noscript> srcs (GTM's ns.html fallback). */
  frameSrcs: string[];
}

export const TAG_META: Record<GoogleTagType, { label: string; short: string }> = {
  gtm: { label: 'Google Tag Manager', short: 'GTM' },
  ga4: { label: 'Google Analytics 4', short: 'GA4' },
  ua: { label: 'Universal Analytics', short: 'UA' },
  ads: { label: 'Google Ads', short: 'Ads' },
  floodlight: { label: 'Floodlight (Campaign Manager)', short: 'Floodlight' },
};
