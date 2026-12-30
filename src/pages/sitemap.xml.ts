import type { APIRoute } from 'astro';
import { PUBLIC_SITE_URL } from 'astro:env/client';
import { HOURS } from '@/lib/cache';
import { loadDraftOrder } from '@/lib/order/load';
import { sitemapEntries, sitemapXml } from '@/lib/seo';
import { loadSimulatorData } from '@/lib/simulator/data';

export const GET: APIRoute = async ({ cache }) => {
  const [order, data] = await Promise.all([loadDraftOrder(), loadSimulatorData()]);
  cache.set(HOURS);
  const boardIsReal = !data.prospects.some((prospect) => prospect.placeholder);
  return new Response(sitemapXml(sitemapEntries(order.updatedAt, boardIsReal), PUBLIC_SITE_URL), {
    headers: { 'Content-Type': 'application/xml', 'Cache-Control': 'public, max-age=3600' },
  });
};
