import cloudflare from '@astrojs/cloudflare';
import { cacheCloudflare } from '@astrojs/cloudflare/cache';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, envField } from 'astro/config';

export default defineConfig({
  site: 'https://draftsimulatorpro.com',
  output: 'server',
  // Auth state lives in Supabase cookies, so no KV-backed Astro session store is needed.
  session: false,
  // Keeps the space where a line of text breaks before a link. The default drops it.
  compressHTML: true,
  adapter: cloudflare({ imageService: 'passthrough' }),
  // Turns on Cloudflare's cache in front of the Worker. A response is stored only when its route
  // calls cache.set(), so anything about one visitor stays out of it.
  cache: { provider: cacheCloudflare() },
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
  env: {
    schema: {
      // Public values are inlined at build time. All are optional so the app
      // builds and reports "not configured" before a Supabase project exists.
      PUBLIC_SITE_URL: envField.string({
        context: 'client',
        access: 'public',
        url: true,
        default: 'https://draftsimulatorpro.com',
      }),
      PUBLIC_SUPABASE_URL: envField.string({
        context: 'client',
        access: 'public',
        url: true,
        optional: true,
      }),
      PUBLIC_SUPABASE_PUBLISHABLE_KEY: envField.string({
        context: 'client',
        access: 'public',
        optional: true,
      }),
      // Shows the Google button. Turn it on after setting up Google in Supabase Auth.
      PUBLIC_GOOGLE_SIGN_IN: envField.boolean({
        context: 'client',
        access: 'public',
        default: false,
      }),
      // The site's name in Plausible. Without it no analytics are sent.
      PUBLIC_PLAUSIBLE_DOMAIN: envField.string({
        context: 'client',
        access: 'public',
        optional: true,
      }),
      // Shows the space reserved for ads on summary pages. Off until there are ads to put there.
      PUBLIC_AD_SLOTS: envField.boolean({
        context: 'client',
        access: 'public',
        default: false,
      }),
      // Applies the free plan's limits in src/lib/entitlements.ts. Off means everyone gets everything.
      ENABLE_PRO_GATES: envField.boolean({
        context: 'server',
        access: 'secret',
        default: false,
      }),
      // Bypasses RLS. Read at runtime from Worker secrets, never bundled.
      SUPABASE_SECRET_KEY: envField.string({
        context: 'server',
        access: 'secret',
        optional: true,
      }),
    },
  },
});
