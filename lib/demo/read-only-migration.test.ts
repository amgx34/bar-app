// Static checks only: no Postgres is available to run the SQL itself.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'supabase/migrations');
const FILE = '20261127000000_demo_read_only.sql';
const files = readdirSync(DIR).filter((f) => f.endsWith('.sql'));
const read = (f: string) => readFileSync(join(DIR, f), 'utf8').replace(/--.*$/gm, '');
// Deliberately NOT in supabase/migrations: it has never run on any Postgres, so no
// "apply every migration" step may pick it up.
const OPTIONAL = join(process.cwd(), 'supabase/optional', FILE);
const sql = () => readFileSync(OPTIONAL, 'utf8').replace(/--.*$/gm, '');

/** name -> { org: has organization_id, parents: referenced tables } for every table any migration creates or alters. */
function tables() {
  const out = new Map<string, { created: boolean; org: boolean; parents: Set<string> }>();
  const at = (n: string) => out.get(n) ?? out.set(n, { created: false, org: false, parents: new Set() }).get(n)!;
  for (const f of files) {
    for (const m of read(f).matchAll(/(?:create table(?: if not exists)?|alter table(?: if exists)?(?: only)?)\s+(?:public\.)?(\w+)([^;]*);/gi)) {
      const t = at(m[1].toLowerCase());
      if (/^create/i.test(m[0])) t.created = true;
      if (/(^|[(,]|add column(?: if not exists)?)\s*organization_id\s/im.test(m[2])) t.org = true;
      for (const r of m[2].matchAll(/references\s+(?:public\.)?(\w+)(?!\.)/gi)) t.parents.add(r[1].toLowerCase());
    }
  }
  return out;
}

describe('demo read-only migration', () => {
  it('cannot be applied by accident: outside migrations, one transaction, refuses unless edited to yes', () => {
    expect(files).not.toContain(FILE);
    const s = sql().trim();
    expect(s).toMatch(/^begin;\s*set local rail\.apply_demo_read_only = 'no';\s*do \$\$[\s\S]*?is distinct from 'yes'[\s\S]*?raise exception/i);
    expect(s).toMatch(/commit;$/i);
  });

  it('maps every table that inherits tenancy through a parent', () => {
    const all = tables();
    const scoped = new Set([...all].filter(([, t]) => t.org).map(([n]) => n));
    // Tables only ever ALTERed here (inventory_items, usage_logs) were created outside the repo with their own organization_id.
    const inherited = [...all].filter(([, t]) => t.created && !t.org && [...t.parents].some((p) => scoped.has(p))).map(([n]) => n);
    expect(inherited.sort()).toEqual(['pos_bundle_components', 'weigh_report_items']);
    for (const t of inherited) expect(sql()).toMatch(new RegExp(`when p_table = '${t}'|p_table = '${t}' then`));
  });

  it('attaches one trigger to every public table, found at apply time, for insert, update and delete', () => {
    const s = sql();
    expect(s).toMatch(/information_schema\.tables[\s\S]*table_schema = 'public'[\s\S]*'BASE TABLE'/);
    expect(s).toMatch(/before insert or update or delete on public\.%I for each row/);
  });

  it('adds is_read_only, marks the three sample bars, and is safe to run twice', () => {
    const s = sql();
    expect(s).toMatch(/add column if not exists is_read_only boolean not null default false/);
    for (const slug of ['rail-demo-tavern', 'rail-demo-lounge', 'rail-demo-corner']) expect(s).toContain(`'${slug}'`);
    expect(s).not.toMatch(/create function/i);
    expect(s.match(/create (restrictive )?(trigger|policy)/gi)!.length).toBeLessThanOrEqual(s.match(/drop (trigger|policy) if exists/gi)!.length);
  });

  it('lets only a service_role request carrying the seed marker through; the header alone is never enough', () => {
    expect(sql()).toMatch(/->>\s*'role'[^;]*=\s*'service_role'\s*and[^;]*'x-rail-seed'/);
    expect(sql()).toMatch(/session_user <> 'authenticator'/);
  });

  it('refuses writes made by a signed-in sample visitor to any bar, and in Storage', () => {
    expect(sql()).toMatch(/rail_demo_actor\(\)/);
    expect(sql()).toMatch(/as restrictive for insert[\s\S]*as restrictive for update[\s\S]*as restrictive for delete/);
  });

  it('takes the privileged functions away from anon and authenticated', () => {
    for (const fn of ['pos_apply_item_sales', 'inventory_apply_count', 'dd_commit_account', 'dd_delete_account', 'rate_limit_hit', 'rate_limit_sweep', 'prune_jsonb_payloads'])
      expect(sql()).toContain(`'${fn}'`);
    expect(sql()).toMatch(/revoke execute on function %s from public, anon, authenticated/);
  });

  it('a later migration that creates a table must attach the guard to it', () => {
    for (const f of files.filter((f) => /^\d{14}/.test(f) && f > FILE && /create table/i.test(read(f))))
      expect(read(f), f).toContain('rail_demo_attach()');
  });
});
