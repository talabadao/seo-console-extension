import React from 'react';
import type { PageReport } from '@/lib/types';
import type { ContainerResult, PageTags } from '@/lib/gtags/types';
import { collectTags, readContainer } from './analyze';

export interface TagState extends PageTags {
  /** Container id → what its published file holds; absent while being read. */
  containers: Record<string, ContainerResult>;
}

/**
 * Tag data for the current page. While the Tags tab is open this re-reads the
 * page (tags often load after the first analysis) and then each GTM container,
 * filling in results as they arrive.
 */
export function useTags(report: PageReport | null, tabId: number | null, open: boolean) {
  const [state, setState] = React.useState<TagState & { for: number }>({ for: -1, tags: [], parents: {}, containers: {} });
  const [attempt, setAttempt] = React.useState(0);
  const forId = report?.collectedAt ?? -1;

  React.useEffect(() => {
    if (!open || !report || tabId == null) return;
    let live = true;
    (async () => {
      const page = (await collectTags(tabId)) ?? { tags: report.gtags, parents: {} };
      if (!live) return;
      // Keep containers already read for this page; only failures are retried.
      setState((s) => ({
        for: forId,
        ...page,
        containers: s.for === forId ? Object.fromEntries(Object.entries(s.containers).filter(([, r]) => r.ok)) : {},
      }));
      await Promise.all(
        page.tags
          .filter((t) => t.type === 'gtm')
          .map(async (t) => {
            const result = await readContainer(tabId, t);
            if (live) setState((s) => ({ ...s, containers: { ...s.containers, [t.id]: result } }));
          }),
      );
    })();
    return () => {
      live = false;
    };
  }, [open, report, tabId, forId, attempt]);

  const current: TagState = state.for === forId ? state : { tags: report?.gtags ?? [], parents: {}, containers: {} };
  return { state: current, retry: React.useCallback(() => setAttempt((n) => n + 1), []) };
}
