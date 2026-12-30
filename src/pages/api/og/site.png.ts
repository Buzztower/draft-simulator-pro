import type { APIRoute } from 'astro';
import { createElement } from 'react';
import { DRAFT_YEAR } from '@/lib/draft/year';
import { SiteCard } from '@/lib/og/cards';
import { cardResponse } from '@/lib/og/respond';

export const GET: APIRoute = (context) =>
  cardResponse(context, async () => createElement(SiteCard, { year: DRAFT_YEAR }));
