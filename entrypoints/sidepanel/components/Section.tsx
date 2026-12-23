import React from 'react';
import { Chevron, cn, focusRing } from './ui';

export type SectionId =
  | 'headings'
  | 'robots'
  | 'sitemap'
  | 'images'
  | 'links'
  | 'schema'
  | 'social'
  | 'languages'
  | 'javascript';

export interface OpenState {
  open: ReadonlySet<SectionId>;
  onToggle: (id: SectionId) => void;
}

/**
 * A row in a card that opens in place. The headline (value, sub) shows without
 * opening; with no children there is nothing more to see, so it is not a button.
 */
export function Section({
  id,
  label,
  count,
  value,
  sub,
  below,
  children,
  open,
  onToggle,
}: OpenState & {
  id: SectionId;
  label: string;
  count?: number;
  value: React.ReactNode;
  /** Second line of the headline. */
  sub?: React.ReactNode;
  /** Shown under the headline while closed, outside the button. */
  below?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const isOpen = !!children && open.has(id);
  // Stays mounted after the first open, so link-check results survive closing.
  const [mounted, setMounted] = React.useState(isOpen);
  if (isOpen && !mounted) setMounted(true);

  const toggle = () => {
    // Closing from deep inside a long list: keep the row where the reader is.
    const row = ref.current;
    const scroller = row?.closest('main');
    if (isOpen && row && scroller && row.getBoundingClientRect().top < scroller.getBoundingClientRect().top) {
      row.scrollIntoView({ block: 'start' });
    }
    onToggle(id);
  };

  const head = (
    <>
      <span className="flex items-center gap-1.5">
        <span className="shrink-0 text-[13px] font-semibold text-fg">{label}</span>
        {count != null && <span className="tnum shrink-0 text-[12px] text-muted">{count.toLocaleString('en-US')}</span>}
        <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5 text-right">{value}</span>
        {children && <Chevron open={isOpen} />}
      </span>
      {sub && <span className="mt-1 flex min-h-5 items-center gap-1.5 pr-5 text-[12px] text-muted">{sub}</span>}
    </>
  );
  const box = 'block w-full px-3 py-2.5 text-left group-first/section:rounded-t-xl';

  return (
    <div ref={ref} className="group/section border-t border-hairline-soft first:border-0">
      {children ? (
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={`section-${id}`}
          onClick={toggle}
          className={cn(
            box,
            // -top-3 cancels the scroller's padding, so it sticks flush to the tab bar.
            'transition-colors duration-100 hover:bg-hover',
            isOpen ? 'sticky -top-3 z-10 border-b border-hairline-soft bg-hover' : cn('bg-card', !below && 'group-last/section:rounded-b-xl'),
            focusRing,
          )}
        >
          {head}
        </button>
      ) : (
        <div className={box}>{head}</div>
      )}
      {below && !isOpen && <div className="px-3 pb-2.5">{below}</div>}
      {children && (
        <div id={`section-${id}`} className={cn('ui-expand', isOpen && 'is-open')}>
          <div>{mounted && <div className="bg-canvas p-3 group-last/section:rounded-b-xl">{children}</div>}</div>
        </div>
      )}
    </div>
  );
}
