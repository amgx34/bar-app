// Two saves said "done" while the database said no. That is wrong for every bar, not only the sample one.
import { describe, it, expect, vi } from 'vitest';

const failing = vi.hoisted(() => {
  const q: Record<string, unknown> = {};
  for (const m of ['from', 'update', 'delete', 'eq']) q[m] = () => q;
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ error: { message: 'nope' } }).then(ok);
  return q;
});
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers(), cookies: async () => ({}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => failing }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => failing }));
vi.mock('@/lib/org', () => ({ getCurrentOrg: async () => ({ org: { id: 'o', bar_settings: {} }, role: 'owner' }), getAuthUser: vi.fn() }));

describe('a refused write is not reported as done', () => {
  it('deleting a weigh report', async () => {
    const { deleteWeighReport } = await import('@/app/(app)/app/inventory/weigh/actions');
    await expect(deleteWeighReport('r')).rejects.toThrow('nope');
  });
  it('saving the direct deposit phone', async () => {
    const { saveAdminPhone } = await import('@/app/(app)/app/payroll/direct-deposit-actions');
    await expect(saveAdminPhone('+15555550100')).rejects.toThrow('nope');
  });
});
