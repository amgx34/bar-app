import { describe, it, expect, vi, afterEach } from 'vitest';

const result: { data: unknown; error: { code?: string; message: string } | null } = { data: null, error: null };
vi.mock('@/lib/supabase/admin', () => {
  const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => result };
  return { createAdminClient: () => ({ from: () => chain }) };
});
const { getOrgBillingLookup } = await import('./store');

afterEach(() => vi.restoreAllMocks());

describe('getOrgBillingLookup', () => {
  it('stays quiet when the org_billing migration is not applied', async () => {
    result.error = { code: 'PGRST205', message: "Could not find the table 'public.org_billing' in the schema cache" };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await getOrgBillingLookup('o')).toEqual({ row: null, failed: true });
    expect(spy).not.toHaveBeenCalled();
  });
  it('still logs a real failure', async () => {
    result.error = { code: '57014', message: 'timeout' };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await getOrgBillingLookup('o')).failed).toBe(true);
    expect(spy).toHaveBeenCalled();
  });
});
