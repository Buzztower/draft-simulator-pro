import { useEffect, useId, useRef, type ReactNode } from 'react';

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Stays in view under the scrolling content. */
  footer?: ReactNode;
  /** Drawer sits on the right edge on wide screens. Both are bottom sheets on phones. */
  kind?: 'modal' | 'drawer';
}

const shape = {
  modal: 'sm:m-auto sm:max-h-[min(48rem,92dvh)] sm:max-w-3xl sm:border',
  drawer: 'sm:ml-auto sm:mr-0 sm:h-dvh sm:max-h-none sm:max-w-md sm:border-y-0 sm:border-l',
};

/** Mount to open, unmount to close. The browser handles focus, Esc and the inert page behind. */
export function Dialog({ title, onClose, children, footer, kind = 'modal' }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === ref.current && onClose()}
      className={`mx-0 mt-auto mb-0 max-h-[92dvh] w-full max-w-none border-t border-border-strong bg-surface p-0 text-primary backdrop:bg-canvas/80 ${shape[kind]}`}
    >
      <div className="flex max-h-[inherit] flex-col sm:h-full">
        <header className="flex items-center justify-between gap-4 border-b border-border py-2 pr-2 pl-5">
          <h2 id={titleId} className="font-display text-heading font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-sm px-3 text-label font-medium text-secondary transition-colors hover:bg-hover hover:text-primary"
          >
            Close
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <footer className="border-t border-border px-5 py-4">{footer}</footer>}
      </div>
    </dialog>
  );
}
