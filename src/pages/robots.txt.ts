import type { APIRoute } from 'astro';
import { PUBLIC_SITE_URL } from 'astro:env/client';

// Share cards stay open: X and Reddit read this file before they fetch a preview image.
// Mocks and the draft room are kept out of search by a noindex tag, which a crawler can only
// see if it is allowed to open the page.
export const GET: APIRoute = () =>
  new Response(
    [
      'User-agent: *',
      'Allow: /api/og/',
      'Disallow: /api/',
      'Disallow: /admin',
      'Disallow: /auth/',
      '',
      `Sitemap: ${new URL('/sitemap.xml', PUBLIC_SITE_URL).href}`,
      '',
    ].join('\n'),
    {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    },
  );
