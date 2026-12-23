// Google tag detection: which Google tags are on the page, and which GTM
// container wraps which of them.

export type GoogleTagType = 'gtm' | 'gt' | 'ga4' | 'ads' | 'floodlight' | 'ua';

/** Strongest evidence for a tag on the page, strongest first. */
export type GoogleTagVia = 'hit' | 'script' | 'noscript' | 'inline';

export interface GoogleTag {
  type: GoogleTagType;
  /** Normalised id, e.g. GTM-ABC123, G-XXXX, AW-123, DC-123, UA-123-4. */
  id: string;
  /** Strongest evidence seen on the page. */
  via: GoogleTagVia;
  /** Universal Analytics no longer collects data. */
  deprecated?: boolean;
  /** Script URL that loaded it (GTM may be served from a first-party domain). */
  src?: string;
  /** Its gtag.js was added by the site itself, not by a container. */
  direct?: boolean;
}

/** What one read of the page returns. */
export interface PageTags {
  tags: GoogleTag[];
  /** Tag id → id of the container or tag that loaded it, as Google's runtime recorded it. */
  parents: Record<string, string>;
}

/** Raw page signals the detector reads (DOM-free, so it can be unit-tested). */
export interface GoogleTagSignals {
  /** External script srcs from the live DOM, so container-injected ones count. */
  scriptSrcs: string[];
  inlineScripts: string[];
  /** GTM's <noscript> ns.html fallback. */
  frameSrcs: string[];
  /** Requests the page has made (Resource Timing): shows which tags sent a hit. */
  requestUrls: string[];
}

export interface TagRef {
  type: GoogleTagType;
  id: string;
}

/** A tag id the container takes from the page's data layer instead of storing it. */
export interface TagVariable {
  name: string;
  /** Set for fields that hold a bare number (Google Ads, Floodlight). */
  prefix?: 'AW' | 'DC';
}

/** What a published container file says it holds. */
export type ContainerResult =
  | {
      ok: true;
      tags: TagRef[];
      variables: TagVariable[];
      /** Tags of any kind in the container, Google or not. */
      total: number;
      /** false = the file didn't parse, ids come from a text scan */
      parsed: boolean;
    }
  | { ok: false; error: string };

export const TAG_LABEL: Record<GoogleTagType, string> = {
  gtm: 'Google Tag Manager',
  gt: 'Google tag',
  ga4: 'Google Analytics 4',
  ads: 'Google Ads',
  floodlight: 'Floodlight',
  ua: 'Universal Analytics',
};
