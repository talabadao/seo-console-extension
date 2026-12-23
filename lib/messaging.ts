import type { DomCollection, HttpRecord } from './types';
import type { LinkResult, SourceSnapshot } from './audit/types';
import type { IndexState } from './indexcheck';

export const MSG = {
  COLLECT_DOM: 'seo-console/collect-dom',
  COLLECT_TAGS: 'seo-console/collect-tags',
  TAG_VARIABLES: 'seo-console/tag-variables',
  GET_HTTP: 'seo-console/get-http',
  HIGHLIGHT: 'seo-console/highlight',
  CLEAR_HIGHLIGHT: 'seo-console/clear-highlight',
  COLLECT_SOURCE: 'seo-console/collect-source',
  FETCH_ROBOTS: 'seo-console/fetch-robots',
  CHECK_LINKS: 'seo-console/check-links',
  LINK_RESULT: 'seo-console/link-result',
  LINK_DONE: 'seo-console/link-done',
  URL_CHANGED: 'seo-console/url-changed',
  // page tools
  OUTLINE_HEADINGS: 'seo-console/outline-headings',
  OUTLINE_LINKS: 'seo-console/outline-links',
  RULER: 'seo-console/ruler',
  INSPECTOR: 'seo-console/inspector',
  INSPECTOR_ENDED: 'seo-console/inspector-ended',
  // capture / screenshots
  CAPTURE_METRICS: 'seo-console/capture-metrics',
  CAPTURE_SCROLL: 'seo-console/capture-scroll',
  CAPTURE_SET_FIXED: 'seo-console/capture-set-fixed',
  CAPTURE_AREA: 'seo-console/capture-area',
  // responsive viewer — strip frame-blocking headers while open
  FRAME_BYPASS: 'seo-console/frame-bypass',
  // redirect tracing
  TRACE_REDIRECT: 'seo-console/trace-redirect',
  // site: check (panel → worker → the results tab)
  CHECK_INDEX: 'seo-console/check-index',
  READ_SERP: 'seo-console/read-serp',
} as const;

export type CollectDomRequest = { type: typeof MSG.COLLECT_DOM };
export type CollectDomResponse = DomCollection | { error: string };

export type GetHttpRequest = { type: typeof MSG.GET_HTTP; tabId: number };
export type GetHttpResponse = HttpRecord | null;

export type HighlightRequest = { type: typeof MSG.HIGHLIGHT; selector: string };
export type ClearHighlightRequest = { type: typeof MSG.CLEAR_HIGHLIGHT };

export type CollectSourceRequest = { type: typeof MSG.COLLECT_SOURCE };
export type CollectSourceResponse = SourceSnapshot;

export type FetchRobotsRequest = { type: typeof MSG.FETCH_ROBOTS };
export type FetchRobotsResponse = { found: boolean; status: number | null; text: string };

export type CheckLinksRequest = { type: typeof MSG.CHECK_LINKS; tabId: number; urls: string[] };
export type CheckLinksAck = { started: true; total: number };

export type LinkResultMessage = { type: typeof MSG.LINK_RESULT; tabId: number } & LinkResult;
export type LinkDoneMessage = { type: typeof MSG.LINK_DONE; tabId: number };

export type OutlineHeadingsRequest = { type: typeof MSG.OUTLINE_HEADINGS; on: boolean };
export type OutlineLinksRequest = { type: typeof MSG.OUTLINE_LINKS; on: boolean };
export type RulerRequest = { type: typeof MSG.RULER; on: boolean };
export type InspectorRequest = { type: typeof MSG.INSPECTOR; on: boolean };
export type InspectorEndedMessage = { type: typeof MSG.INSPECTOR_ENDED };

export type CaptureMetricsRequest = { type: typeof MSG.CAPTURE_METRICS };
export type CaptureScrollRequest = { type: typeof MSG.CAPTURE_SCROLL; x: number; y: number };
export type CaptureSetFixedRequest = { type: typeof MSG.CAPTURE_SET_FIXED; hidden: boolean };
export type CaptureAreaRequest = { type: typeof MSG.CAPTURE_AREA };
export type FrameBypassRequest = { type: typeof MSG.FRAME_BYPASS; on: boolean };

export type RedirectHop = { url: string; status: number; location?: string };
export type TraceRedirectRequest = { type: typeof MSG.TRACE_REDIRECT; url: string };
export type TraceRedirectResponse = RedirectHop[];

export type CheckIndexRequest = { type: typeof MSG.CHECK_INDEX; tabId: number; url: string };
export type CheckIndexResponse = { state: IndexState };
