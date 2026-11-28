// proxy.ts rewrites the request headers. A session refreshed inside getUser() must
// still reach the page, or the page spends the old single-use refresh token again
// and the person is signed out.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({ user: null as unknown }));
vi.mock('@supabase/ssr', () => ({
  createServerClient: (_u: string, _k: string, opts: { cookies: { setAll: (c: unknown[]) => void } }) => ({
    auth: {
      getUser: async () => {
        opts.cookies.setAll([{ name: 'sb-token', value: 'NEW', options: { path: '/' } }]);
        return { data: { user: m.user } };
      },
    },
  }),
}));

const request = () => new NextRequest('http://localhost/app/payroll?week=1', {
  headers: { cookie: 'sb-token=OLD; current_org_id=abc', 'x-rail-demo': '1' },
});
const run = async () => (await import('../../proxy')).proxy(request());
const forwarded = (res: Response, name: string) => res.headers.get(`x-middleware-request-${name}`);

beforeEach(() => { m.user = { email: 'owner@realbar.com', app_metadata: {} }; });

describe('proxy keeps a refreshed session', () => {
  it('hands the new cookie to the page and to the browser', async () => {
    const res = await run();
    expect(forwarded(res, 'cookie')).toContain('sb-token=NEW');
    expect(forwarded(res, 'cookie')).toContain('current_org_id=abc');
    expect(res.headers.get('set-cookie')).toContain('sb-token=NEW');
    expect(forwarded(res, 'x-path-query')).toBe('/app/payroll?week=1');
    expect(forwarded(res, 'x-rail-demo')).toBeNull();
  });

  it('does the same for the sample visitor', async () => {
    m.user = { email: 'shared-visitor@demo.example' };
    const res = await run();
    expect(forwarded(res, 'cookie')).toContain('sb-token=NEW');
    expect(res.headers.get('set-cookie')).toContain('sb-token=NEW');
    expect(forwarded(res, 'x-rail-demo')).toBe('1');
  });
});
