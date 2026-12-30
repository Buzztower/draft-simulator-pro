import type { APIRoute } from 'astro';
import { createElement } from 'react';
import { MockCard } from '@/lib/og/cards';
import { cardResponse } from '@/lib/og/respond';
import { mockCard } from '@/lib/share';
import { loadSharedMock } from '@/lib/simulator/mocks';

export const GET: APIRoute = (context) =>
  cardResponse(context, async () => {
    const mock = await loadSharedMock(context.params.slug ?? '');
    return mock && createElement(MockCard, { card: mockCard(mock.report) });
  });
