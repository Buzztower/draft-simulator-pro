import type { ReactNode } from 'react';

export const DRAFT_VIEWS = ['Board', 'Prospects', 'My Picks', 'Trades'] as const;
type MainView = (typeof DRAFT_VIEWS)[number];
/** Room is only there when people draft together. */
export type DraftView = MainView | 'Room';

export interface DraftBoardShellProps {
  /** Contents of the On the Clock bar: top of the room on desktop, pinned to the bottom on mobile. */
  clockBar: ReactNode;
  /** Fills the bar when the user is up: green, then amber and red as time runs out. */
  clockTone?: 'emerald' | 'amber' | 'red';
  panels: Record<MainView, ReactNode> & { Room?: ReactNode };
  /** The panel shown when there is only room for one. */
  view: DraftView;
  onViewChange: (view: DraftView) => void;
  /** Panels that scroll their own content, such as a virtualized list. */
  selfScrolling?: readonly DraftView[];
  /** Floats over the panels, for something that needs an answer. */
  overlay?: ReactNode;
  /** A line across the top, for something that went wrong. */
  notice?: ReactNode;
}

const barTones = {
  emerald: 'border-emerald bg-emerald text-canvas',
  amber: 'border-amber bg-amber text-canvas',
  red: 'border-red bg-red text-canvas',
};

const placement: Record<DraftView, string> = {
  Board: '@4xl:col-start-1 @4xl:row-span-2 @4xl:border-r',
  Room: '@4xl:col-start-1 @4xl:row-start-2 @4xl:border-t @4xl:border-r',
  Prospects: '@4xl:col-start-2 @4xl:row-span-2 @4xl:border-r',
  'My Picks': '@4xl:col-start-3 @4xl:row-start-1 @4xl:border-b',
  Trades: '@4xl:col-start-3 @4xl:row-start-2',
};

/**
 * Fills its parent's height. Layout follows the width of the container, not the
 * viewport: three columns from 56rem, otherwise one panel with a view switcher.
 */
export function DraftBoardShell({
  clockBar,
  clockTone,
  panels,
  view,
  onViewChange,
  selfScrolling = [],
  overlay,
  notice,
}: DraftBoardShellProps) {
  const views: DraftView[] = panels.Room ? [...DRAFT_VIEWS, 'Room'] : [...DRAFT_VIEWS];
  /** The room's panel sits under the board, which gives up the second row for it. */
  const place = (name: DraftView) =>
    name === 'Board' && panels.Room
      ? '@4xl:col-start-1 @4xl:row-start-1 @4xl:border-r'
      : placement[name];
  return (
    <div className="@container h-full bg-canvas">
      <div className="flex h-full flex-col">
        <section
          aria-label="On the clock"
          className={`order-last border-t px-4 py-3 @4xl:order-first @4xl:border-t-0 @4xl:border-b @4xl:py-4 ${clockTone ? barTones[clockTone] : 'border-border-strong bg-surface'}`}
        >
          {clockBar}
        </section>
        <nav aria-label="Draft room views" className="border-b border-border @4xl:hidden">
          <ul className="grid auto-cols-fr grid-flow-col">
            {views.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  aria-pressed={name === view}
                  onClick={() => onViewChange(name)}
                  className="min-h-12 w-full border-b-2 border-transparent text-label font-medium text-secondary -outline-offset-2! transition-colors hover:text-primary aria-pressed:border-emerald aria-pressed:text-primary"
                >
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        {notice}
        <div
          className={`relative min-h-0 flex-1 @4xl:grid @4xl:grid-cols-[18.5rem_minmax(0,1fr)_18.5rem] ${panels.Room ? '@4xl:grid-rows-2' : '@4xl:grid-rows-[minmax(0,3fr)_minmax(0,2fr)]'}`}
        >
          {views.map((name) => (
            <section
              key={name}
              aria-label={name}
              tabIndex={selfScrolling.includes(name) ? undefined : 0}
              className={`relative h-full min-h-0 border-border p-4 -outline-offset-2! ${place(name)} ${
                selfScrolling.includes(name)
                  ? `flex-col overflow-hidden @4xl:flex ${name === view ? 'flex' : 'hidden'}`
                  : `overflow-y-auto @4xl:block ${name === view ? '' : 'hidden'}`
              }`}
            >
              <h2 className="mb-3 hidden font-display text-heading font-semibold @4xl:block">
                {name}
              </h2>
              {panels[name]}
            </section>
          ))}
          {overlay}
        </div>
      </div>
    </div>
  );
}
