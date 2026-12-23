import React from 'react';
import type { PageReport } from '@/lib/types';
import {
  analyzeActiveTab,
  clearContainerCache,
  clearHighlightInTab,
  highlightInTab,
  runAudit,
  withRedirects,
  type AnalyzeResult,
} from './analyze';
import { useTags } from './useTags';
import { clearSitemapCache, useSitemaps } from './sitemaps';
import { clearIndexChecks } from './indexChecks';
import { HighlightContext, IconButton, cn, focusRing } from './components/ui';
import Summary, { type AuditState } from './components/Summary';
import type { SectionId } from './components/Section';
import { ToolsPanel } from './components/Tools';
import { TechPanel } from './components/Tech';
import { TagsPanel } from './components/Tags';
import { MSG } from '@/lib/messaging';
import { loadSettings } from '@/lib/settings';

type TabId = 'summary' | 'tags' | 'tech' | 'tools';
type Theme = 'system' | 'light' | 'dark';

function useTheme() {
  const [theme, setTheme] = React.useState<Theme>(() => {
    try {
      return (localStorage.getItem('seo-console-theme') as Theme) || 'system';
    } catch {
      return 'system';
    }
  });
  React.useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('seo-console-theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);
  return [theme, setTheme] as const;
}

export default function App() {
  const [state, setState] = React.useState<AnalyzeResult>({ report: null, tab: null, error: null });
  const [loading, setLoading] = React.useState(true);
  const [tab, setTab] = React.useState<TabId>('summary');
  const [theme, setTheme] = useTheme();
  const [audit, setAudit] = React.useState<AuditState>({ for: -1, data: null, loading: false });
  // Which Summary sections are open; kept while moving between pages and tabs.
  const [open, setOpen] = React.useState<ReadonlySet<SectionId>>(new Set());
  const tabIdRef = React.useRef<number | null>(null);
  const spaTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const run = React.useCallback(async () => {
    setLoading(true);
    const res = await analyzeActiveTab();
    tabIdRef.current = res.tab?.id ?? null;
    setState(res);
    setLoading(false);
    if (res.report?.http.traceStart) {
      const report = await withRedirects(res.report);
      setState((s) => (s.report === res.report ? { ...s, report } : s));
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    loadSettings().then(() => {
      if (active) run();
    });

    const onActivated = () => run();
    const onUpdated = (_tabId: number, info: chrome.tabs.TabChangeInfo, t: chrome.tabs.Tab) => {
      if (info.status === 'complete' && t.active) run();
    };
    // SPA navigations (history.pushState) from the content script → re-analyze.
    const onMessage = (msg: { type?: string }, sender: chrome.runtime.MessageSender) => {
      if (msg?.type === MSG.URL_CHANGED && sender.tab?.id === tabIdRef.current) {
        if (spaTimer.current) clearTimeout(spaTimer.current);
        spaTimer.current = setTimeout(run, 500);
      }
    };
    chrome.tabs.onActivated.addListener(onActivated);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.runtime.onMessage.addListener(onMessage);
    return () => {
      active = false;
      chrome.tabs.onActivated.removeListener(onActivated);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.runtime.onMessage.removeListener(onMessage);
    };
  }, [run]);

  const highlight = React.useCallback((selector?: string) => {
    if (tabIdRef.current == null) return;
    if (selector) highlightInTab(tabIdRef.current, selector);
    else clearHighlightInTab(tabIdRef.current);
  }, []);

  // Hard reload: clear cache for the page (like Ctrl+Shift+R). The onUpdated
  // 'complete' listener then re-analyzes automatically.
  const hardReload = React.useCallback(() => {
    const id = tabIdRef.current;
    clearContainerCache();
    clearSitemapCache();
    clearIndexChecks();
    if (id != null) chrome.tabs.reload(id, { bypassCache: true }).catch(() => {});
  }, []);

  const report = state.report;

  const { state: tags, retry: retryTags } = useTags(report, state.tab?.id ?? null, tab === 'tags');

  // The audit makes extra requests (source HTML, robots.txt), so it runs
  // only while the Summary, which shows it, is in view.
  const wantsAudit = tab === 'summary';
  React.useEffect(() => {
    if (!wantsAudit || !report || tabIdRef.current == null) return;
    if (audit.for === report.collectedAt) return;
    const tid = tabIdRef.current;
    const forId = report.collectedAt;
    setAudit({ for: forId, data: null, loading: true });
    runAudit(tid, report).catch(() => null).then((data) => setAudit((a) => (a.for === forId ? { for: forId, data, loading: false } : a)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsAudit, report]);

  const auditData = report && audit.for === report.collectedAt ? audit.data : null;
  const sitemaps = useSitemaps(auditData ? audit.for : null, auditData?.robots.sitemaps ?? null, originOf(report?.finalUrl));

  const toggleDetail = React.useCallback((id: SectionId) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  return (
    <HighlightContext.Provider value={highlight}>
      <div className="flex h-full flex-col bg-canvas text-fg">
        <Header
          url={state.tab?.url}
          loading={loading}
          onReload={hardReload}
          theme={theme}
          onCycleTheme={() => setTheme(theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system')}
        />
        {report && <TabBar active={tab} onChange={setTab} counts={{ tags: tags.tags.length, tech: report.technologies.length }} />}

        <main className="flex-1 overflow-y-auto px-3 py-3">
          {loading && !report ? (
            <Loading />
          ) : state.error ? (
            <ErrorView message={state.error} onRetry={run} />
          ) : report ? (
            <div key={tab} role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label} className="anim-fade">
              {tab === 'summary' && (
                <Summary
                  report={report}
                  tabId={state.tab?.id ?? -1}
                  audit={audit.for === report.collectedAt ? audit : null}
                  sitemaps={sitemaps}
                  open={open}
                  onToggle={toggleDetail}
                />
              )}
              {tab === 'tags' && <TagsPanel state={tags} onRetry={retryTags} />}
              {tab === 'tech' && <TechPanel report={report} />}
              {tab === 'tools' && <ToolsPanel report={report} tabId={state.tab?.id ?? -1} />}
            </div>
          ) : (
            <Loading />
          )}
        </main>
      </div>
    </HighlightContext.Provider>
  );
}

function originOf(url?: string): string {
  try {
    return url ? new URL(url).origin : '';
  } catch {
    return '';
  }
}

function Header({
  url,
  loading,
  onReload,
  theme,
  onCycleTheme,
}: {
  url?: string;
  loading: boolean;
  onReload: () => void;
  theme: Theme;
  onCycleTheme: () => void;
}) {
  return (
    // Chrome's side panel bar above already shows the name and icon.
    <header className="flex items-center border-b border-hairline bg-card py-0.5 pl-3 pr-1.5">
      <div className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted" title={url}>
        {url}
      </div>
      <ThemeToggle theme={theme} onClick={onCycleTheme} />
      <IconButton title="Hard reload (clear cache) and re-analyze" onClick={onReload}>
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className={loading ? 'animate-spin' : ''}
        >
          <path d="M23 4v6h-6M1 20v-6h6" />
          <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
        </svg>
      </IconButton>
    </header>
  );
}

function ThemeToggle({ theme, onClick }: { theme: Theme; onClick: () => void }) {
  const label = theme === 'system' ? 'Theme: system' : theme === 'light' ? 'Theme: light' : 'Theme: dark';
  return (
    <IconButton title={label} onClick={onClick}>
      {theme === 'system' ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      ) : theme === 'light' ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
        </svg>
      )}
    </IconButton>
  );
}

const TABS: { id: TabId; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'tags', label: 'Tags' },
  { id: 'tech', label: 'Tech' },
  { id: 'tools', label: 'Tools' },
];

/** Four equal columns: every tab is visible at any panel width. */
function TabBar({
  active,
  onChange,
  counts,
}: {
  active: TabId;
  onChange: (t: TabId) => void;
  counts: Partial<Record<TabId, number>>;
}) {
  return (
    <div role="tablist" aria-label="Views" className="grid grid-cols-4 border-b border-hairline bg-card px-2">
      {TABS.map((t) => {
        const n = counts[t.id];
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active === t.id}
            onClick={() => onChange(t.id)}
            className={cn(
              '-mb-px border-b-2 py-2 text-[12.5px] font-medium transition-colors duration-100',
              focusRing,
              active === t.id ? 'border-ink text-fg' : 'border-transparent text-muted hover:text-fg',
            )}
          >
            {t.label}
            {!!n && <span className="tnum ml-1 text-[11px] font-normal text-muted">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Loading() {
  return (
    <div className="flex h-40 items-center justify-center gap-2 text-muted">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin">
        <path d="M21 12a9 9 0 1 1-6.219-8.56" />
      </svg>
      Analyzing page…
    </div>
  );
}

function ErrorView({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mt-6 rounded-xl border border-hairline bg-card p-5 text-center shadow-[var(--brand-elevation-rest)]">
      <div className="mb-1 font-medium text-fg">Can’t analyze this page</div>
      <p className="mx-auto max-w-xs text-[12px] leading-relaxed text-muted">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className={cn(
          'mt-3 rounded-md bg-ink px-3 py-1.5 text-[12px] font-semibold text-on-ink hover:bg-[var(--brand-ink-pressed)]',
          focusRing,
        )}
      >
        Retry
      </button>
    </div>
  );
}
