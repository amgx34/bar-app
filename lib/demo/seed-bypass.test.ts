import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const m = vi.hoisted(() => ({ create: vi.fn(() => ({})) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: m.create }));

const headersOf = () => (m.create.mock.calls.at(-1) as unknown[])[2] as { global?: { headers?: Record<string, string> } } | undefined;

describe('the seed marker', () => {
  it('is sent by the seed client and never by the app admin client', async () => {
    const { createAdminClient, createSeedAdminClient } = await import('@/lib/supabase/admin');
    createSeedAdminClient();
    expect(headersOf()?.global?.headers).toEqual({ 'x-rail-seed': '1' });
    createAdminClient();
    expect(headersOf()?.global?.headers).toBeUndefined();
  });

  it('is sent by the demo:seed command too', () => {
    expect(readFileSync('scripts/demo/seed.ts', 'utf8')).toContain('headers: SEED_HEADERS');
  });

  it('the seed marks the bars read-only and carries on when the column is not there yet', () => {
    const s = readFileSync('lib/demo/universal-seed.ts', 'utf8');
    expect(s).toContain('is_read_only: true');
    expect(s).toContain("'PGRST204'");
  });
});
