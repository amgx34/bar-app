import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({ refresh: vi.fn(), seedClient: vi.fn(), purge: vi.fn(), rpc: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/demo/universal-seed', () => ({ refreshUniversalDemo: m.refresh }));
vi.mock('@/lib/demo/purge', () => ({ purgeExpiredDemoUsers: m.purge }));
vi.mock('@/lib/2touch/poll-emails', () => ({ poll2TouchEmails: vi.fn(async () => ({})) }));
vi.mock('@/app/(app)/app/payroll/actions', () => ({ computePayrollForOrg: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: m.rpc }), createSeedAdminClient: m.seedClient }));
vi.mock('@/lib/notifications/run-daily', () => ({ runDailyNotifications: vi.fn(async () => ({})) }));
vi.mock('@/lib/pos/run-daily-providers', () => ({ runDailyProviderSync: vi.fn(async () => ({})) }));

const get = () => new NextRequest('http://localhost/api/cron/2touch', { headers: { authorization: 'Bearer s3cret' } });
const run = async () => (await (await import('./route')).GET(get())).json();

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('CRON_SECRET', 's3cret');
  vi.stubEnv('DEMO_USER_PASSWORD', '');
  vi.stubEnv('DEMO_ENABLED', '');
  m.refresh.mockResolvedValue({ bars: [1, 2, 3] });
  m.purge.mockResolvedValue({ usersDeleted: 0, orgsDeleted: 0, errors: [] });
  m.rpc.mockResolvedValue({ data: 0, error: null });
});

describe('daily cron and the sample bar', () => {
  it('does nothing for the sample bar by default, even with a password set', async () => {
    vi.stubEnv('DEMO_USER_PASSWORD', 'a-long-random-demo-password-0123456789');
    const body = await run();
    expect(m.refresh).not.toHaveBeenCalled();
    expect(m.seedClient).not.toHaveBeenCalled();
    expect(body.demoRefresh).toEqual({ bars: 0, error: null });
    expect(m.purge).toHaveBeenCalled(); // old per-visitor demos are still swept, as on master
  });

  it('refreshes it when the owner turned it on', async () => {
    vi.stubEnv('DEMO_ENABLED', 'true');
    vi.stubEnv('DEMO_USER_PASSWORD', 'a-long-random-demo-password-0123456789');
    expect((await run()).demoRefresh).toEqual({ bars: 3, error: null });
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });
});
