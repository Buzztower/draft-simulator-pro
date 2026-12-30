/** Keeps an open leaderboard current while the real draft is going on. Browser only. */
import { track } from '@/lib/analytics';

/** Catches anything a dropped broadcast missed. */
const BACKUP_POLL_MS = 60_000;
/** Everyone hears about a pick at the same moment, so their reads are spread out a little. */
const SPREAD_MS = 250;

/** The page draws itself again on the server, and only the scores are swapped in. */
export function watchRealDraft(live: HTMLElement): void {
  let shown = live.innerHTML;
  let reading = false;
  let again = false;

  const refresh = async () => {
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    try {
      const response = await fetch(location.href, { cache: 'no-store' });
      if (!response.ok || response.redirected) return;
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const fresh = page.querySelector('[data-live-scores]');
      if (!fresh || fresh.innerHTML === shown) return;
      const open = [...live.querySelectorAll<HTMLElement>('details[open]')].map(summaryOf);
      const focused = live.contains(document.activeElement) && document.activeElement;
      const focusedSummary =
        focused && focused.closest('details') && summaryOf(focused.closest('details')!);
      shown = fresh.innerHTML;
      live.innerHTML = shown;
      for (const details of live.querySelectorAll('details')) {
        const name = summaryOf(details);
        details.open = open.includes(name);
        if (name === focusedSummary) details.querySelector('summary')!.focus();
      }
    } finally {
      reading = false;
      if (again) {
        again = false;
        void refresh().catch(() => {});
      }
    }
  };
  // The next message or the backup poll tries again.
  const update = () => void refresh().catch(() => {});

  const listen = async () => {
    const { createSupabaseBrowserClient } = await import('@/lib/supabase/browser');
    const supabase = createSupabaseBrowserClient();
    await supabase.realtime.setAuth();
    supabase
      .channel('real-draft', { config: { private: true } })
      .on('broadcast', { event: 'changed' }, () => setTimeout(update, Math.random() * SPREAD_MS))
      .subscribe((status) => status === 'SUBSCRIBED' && update());
  };
  listen().catch(() => {});
  setInterval(() => document.visibilityState === 'visible' && update(), BACKUP_POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') update();
  });

  // On the container, because the buttons are replaced with every update.
  live.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-save-card]')) track('room_shared', { method: 'image' });
    const button = target.closest<HTMLElement>('[data-copy-room]');
    if (!button) return;
    const label = button.textContent;
    try {
      await navigator.clipboard.writeText(button.dataset.copyRoom!);
      button.textContent = 'Link copied';
      track('room_shared', { method: 'link' });
    } catch {
      button.textContent = 'Copying is blocked';
    }
    setTimeout(() => (button.textContent = label), 2500);
  });
}

const summaryOf = (details: Element) =>
  (details as HTMLElement).dataset.member ?? details.querySelector('summary')!.textContent;
