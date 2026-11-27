/* eslint-disable @typescript-eslint/no-explicit-any -- fake admin client */
import { describe, it, expect, vi } from 'vitest';
import { resetDemoUser } from './demo-user';
import { isUniversalDemoUser } from './write-guard';

const db = (users: any[]) => {
  const update = vi.fn(async () => ({ error: null }));
  return { update, client: { auth: { admin: { listUsers: async () => ({ data: { users }, error: null }), updateUserById: update } } } as any };
};
const fixed = { email: 'shared-visitor@demo.example', email_confirm: true, password: 'pw', app_metadata: { rail_shared_demo: true } };

describe('resetDemoUser', () => {
  it('finds the shared visitor by its admin-only marker even after the address was changed', async () => {
    const { client, update } = db([
      { id: 'squatter', email: 'shared-visitor@demo.example' },
      { id: 'demo', email: 'changed@evil.example', app_metadata: { rail_shared_demo: true } },
    ]);
    expect(await resetDemoUser(client, 'pw')).toBe(true);
    expect(update).toHaveBeenCalledWith('demo', fixed);
  });
  it('falls back to the address for a user seeded before the marker existed', async () => {
    const { client, update } = db([{ id: 'demo', email: 'Shared-Visitor@demo.example' }]);
    expect(await resetDemoUser(client, 'pw')).toBe(true);
    expect(update).toHaveBeenCalledWith('demo', fixed);
  });
  it('never touches anyone else, whatever they put in their own profile', async () => {
    const { client, update } = db([{ id: 'real', email: 'owner@realbar.com', user_metadata: { rail_shared_demo: true } }]);
    expect(await resetDemoUser(client, 'pw')).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('isUniversalDemoUser', () => {
  it('still knows the shared visitor after the address was changed', () => {
    expect(isUniversalDemoUser({ email: 'changed@evil.example', app_metadata: { rail_shared_demo: true } })).toBe(true);
    expect(isUniversalDemoUser({ email: 'shared-visitor@demo.example' })).toBe(true);
    expect(isUniversalDemoUser({ email: 'owner@realbar.com', app_metadata: {} })).toBe(false);
    expect(isUniversalDemoUser(null)).toBe(false);
  });
});
