// Static checks only: no Postgres is available to run the SQL itself.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const sql = () => readFileSync('supabase/diagnostics/release-preflight.sql', 'utf8').replace(/--.*$/gm, '');
const code = () => sql().replace(/'(?:[^']|'')*'/g, "''");

describe('release preflight', () => {
  it('is one read-only statement, safe to paste into the live SQL editor', () => {
    expect(code()).not.toMatch(/\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|call|do|copy|lock|set_config|nextval|setval)\b/i);
    expect(code().split(';').filter((s) => s.trim())).toHaveLength(1);
    expect(code().trim()).toMatch(/^with\b/i);
  });

  it('never selects from a table or column this release adds, so it cannot error before they exist', () => {
    expect(code()).not.toMatch(/(from|join)\s+(public\.)?(org_billing|pos_credentials|stripe_events)\b/i);
    expect(code()).not.toMatch(/\.(archived_at|counted_cash|is_read_only)\b/i);
  });

  it('reports every new dependency and the optional demo guard', () => {
    for (const name of ['employees.archived_at', 'z_report_days.counted_cash', 'pos_credentials', 'org_billing',
      'stripe_events', 'inventory_apply_count', 'org_billing_member_read', 'rail_demo_guard', 'is_read_only']) {
      expect(sql(), name).toContain(name);
    }
  });
});
