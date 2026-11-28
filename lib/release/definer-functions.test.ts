// Static checks only: no Postgres is available to run the SQL itself.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'supabase/migrations');
const REVOKE = '20261128000000_revoke_definer_functions.sql';
const strip = (s: string) => s.replace(/--.*$/gm, '');
const read = (p: string) => strip(readFileSync(p, 'utf8'));

const definers = [...new Set(readdirSync(DIR).filter((f) => f.endsWith('.sql') && f !== REVOKE).flatMap((f) =>
  read(join(DIR, f)).split(/create\s+(?:or\s+replace\s+)?function\s+/i).slice(1)
    .filter((body) => /security\s+definer/i.test(body.split(/\$\w*\$/)[0]))
    .map((body) => body.match(/^(?:public\.)?(\w+)/)![1].toLowerCase()),
))].sort();

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [join(dir, e.name)] : []);
}

describe('security definer functions are server only', () => {
  it('knows every security definer function the migrations create', () => {
    expect(definers).toEqual(['dd_commit_account', 'dd_delete_account', 'inventory_apply_count',
      'pos_apply_item_sales', 'prune_jsonb_payloads', 'rate_limit_hit', 'rate_limit_sweep']);
  });

  it('revokes each from public, anon and authenticated, keeps service_role, and skips missing ones', () => {
    const sql = read(join(DIR, REVOKE));
    for (const fn of definers) expect(sql).toContain(`'${fn}'`);
    expect(sql).toMatch(/from pg_catalog\.pg_proc/);
    expect(sql).toMatch(/revoke execute on function %s from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function %s to service_role/);
    expect(sql).not.toMatch(/\b(drop|delete|update|insert|alter|create)\b/i);
  });

  it('every function the app calls by rpc is one of them (so the audit above covers every caller)', () => {
    const called = new Set(['app', 'lib'].flatMap((d) => sources(join(process.cwd(), d)))
      .flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\.rpc\(\s*'(\w+)'/g)].map((m) => m[1])));
    expect([...called].sort()).toEqual(definers);
  });

  it('the owner check query is read only', () => {
    const sql = read(join(process.cwd(), 'supabase/diagnostics/function-exposure.sql'));
    expect(sql).toMatch(/prosecdef/);
    expect(sql.replace(/'[^']*'/g, '')).not.toMatch(/\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|call|do)\b/i);
  });
});
