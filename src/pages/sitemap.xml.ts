import type { APIRoute } from 'astro';
import { PUBLIC_SITE_URL } from 'astro:env/client';
import { HOURS } from '@/lib/cache';
import { loadGms } from '@/lib/gm/load';
import { gmPath } from '@/lib/gm/report';
import { loadDraftOrder } from '@/lib/order/load';
import { sitemapEntries, sitemapXml } from '@/lib/seo';
import { loadSimulatorData } from '@/lib/simulator/data';

export const GET: APIRoute = async ({ cache }) => {
  const [order, data, gms] = await Promise.all([loadDraftOrder(), loadSimulatorData(), loadGms()]);
  cache.set(HOURS);
  const boardIsReal = !data.prospects.some((prospect) => prospect.placeholder);
  const entries = sitemapEntries(order.updatedAt, boardIsReal, gms.map(gmPath));
  return new Response(sitemapXml(entries, PUBLIC_SITE_URL), {
    headers: { 'Content-Type': 'application/xml', 'Cache-Control': 'public, max-age=3600' },
  });
};
