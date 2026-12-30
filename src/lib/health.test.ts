import { describe, expect, it, vi } from 'vitest';
import { getHealthReport } from './health';

const configured = {
  supabaseUrl: 'https://example.supabase.co',
  publishableKey: 'sb_publishable_x',
};

describe('getHealthReport', () => {
  it('is degraded and makes no request when Supabase is not configured', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const report = await getHealthReport({
      supabaseUrl: undefined,
      publishableKey: undefined,
      fetcher,
    });
    expect(report.status).toBe('degraded');
    expect(report.checks.supabase.status).toBe('not_configured');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('is ok when the teams table answers', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('[]'));
    const report = await getHealthReport({ ...configured, fetcher });
    expect(report.status).toBe('ok');
    expect(fetcher.mock.calls[0]?.[1]?.headers).toEqual({ apikey: 'sb_publishable_x' });
  });

  it('reports the HTTP status without leaking the upstream body', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('relation secret_table missing', { status: 404 }));
    const report = await getHealthReport({ ...configured, fetcher });
    expect(report.status).toBe('error');
    expect(report.checks.supabase.detail).toBe('HTTP 404');
    expect(JSON.stringify(report)).not.toContain('secret_table');
  });

  it('reports network failures and timeouts', async () => {
    const unreachable = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('dns'));
    const timeout = vi.fn<typeof fetch>().mockRejectedValue(new DOMException('', 'TimeoutError'));
    const a = await getHealthReport({ ...configured, fetcher: unreachable });
    const b = await getHealthReport({ ...configured, fetcher: timeout });
    expect(a.checks.supabase.detail).toBe('Unreachable');
    expect(b.checks.supabase.detail).toBe('Timed out');
  });
});
