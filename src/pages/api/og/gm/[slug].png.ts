import type { APIRoute } from 'astro';
import { createElement } from 'react';
import { loadGm } from '@/lib/gm/load';
import { GmCard } from '@/lib/og/cards';
import { cardResponse } from '@/lib/og/respond';

/** Grades are worked out again every week, so a card is kept for a day. */
export const GET: APIRoute = (context) =>
  cardResponse(
    context,
    async () => {
      const gm = await loadGm(context.params.slug ?? '');
      return gm && createElement(GmCard, { gm });
    },
    { cacheControl: 'public, max-age=86400' },
  );
