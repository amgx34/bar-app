/**
 * The sample bars' figures, checked end to end: the real seed writes into an
 * in-memory database, then the real pay-run, Books and POS-status code reads it.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { refreshUniversalDemo } from './universal-seed.ts';
import { addDays, localDate } from './universal.ts';
import { demoDisplayEmail, UNIVERSAL_DISPLAY_NAME } from './write-guard.ts';
import { computePayrollForOrg } from '../../app/(app)/app/payroll/actions';
import { diffPayrollRun } from '../payroll/run-diff';
import { unitsPerSale } from '../pos/pour';
import { summariseCosts, buildProfitAndLoss, type CostedUsage, type CostType } from '../books/cost-structure';
import { allocateShipmentCharges } from '../inventory/shipments';
import { splitRevenue, salesTaxFromSettings } from '../books/sales-tax';
import { assessSyncHealth } from '../pos/sync-health';
import { buildChecklist } from '../onboarding/checklist';

// The pay run's imports reach server-only modules; there is no client bundle here.
vi.mock('server-only', () => ({}));

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a test double over untyped rows
type Row = Record<string, any>;

function memoryDb() {
  const tables: Record<string, Row[]> = {};
  const users: Row[] = [];
  let id = 0;
  const from = (name: string) => {
    const t = () => (tables[name] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let op: 'select' | 'delete' | 'update' | 'insert' = 'select';
    let patch: Row = {};
    let made: Row[] = [];
    let one = false;
    const run = () => {
      let data: Row[] = op === 'insert' ? made : t().filter((r) => filters.every((f) => f(r)));
      if (op === 'delete') tables[name] = t().filter((r) => !data.includes(r));
      if (op === 'update') data.forEach((r) => Object.assign(r, patch));
      data = data.map((r) => ({ ...r }));
      return { data: one ? data[0] ?? null : data, error: null };
    };
    const q: Row = {
      select: () => q, order: () => q,
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      gte: (c: string, v: string) => (filters.push((r) => r[c] >= v), q),
      lte: (c: string, v: string) => (filters.push((r) => r[c] <= v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      insert: (rows: Row | Row[]) => {
        op = 'insert';
        made = (Array.isArray(rows) ? rows : [rows]).map((r) => ({ id: `id-${++id}`, ...r }));
        t().push(...made);
        return q;
      },
      upsert: (rows: Row) => q.insert(rows),
      update: (p: Row) => ((op = 'update'), (patch = p), q),
      delete: () => ((op = 'delete'), q),
      single: () => ((one = true), q),
      maybeSingle: () => ((one = true), q),
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    };
    return q;
  };
  const auth = { admin: {
    listUsers: async () => ({ data: { users }, error: null }),
    createUser: async (u: Row) => { const user = { id: 'user-1', ...u }; users.push(user); return { data: { user }, error: null }; },
    updateUserById: async (uid: string, p: Row) => { Object.assign(users.find((u) => u.id === uid)!, p); return { error: null }; },
  } };
  return { tables, users, client: { from, auth } as unknown as SupabaseClient };
}

// A Friday, plus the 3rd of a month: "This month" has to hold up on both.
const CLOCKS = ['2026-11-27T18:00:00Z', '2026-12-03T18:00:00Z', '2026-11-23T18:00:00Z'];

describe.each(CLOCKS)('seeded sample bars at %s', (iso) => {
  const now = new Date(iso);
  const today = localDate(now, 'America/Chicago');
  const mem = memoryDb();
  const slugs = ['rail-demo-tavern', 'rail-demo-lounge', 'rail-demo-corner'];
  const of = (table: string, slug: string): Row[] => {
    const org = mem.tables.organizations.find((o) => o.slug === slug)!;
    return (mem.tables[table] ?? []).filter((r) => r.organization_id === org.id);
  };
  const orgOf = (slug: string) => mem.tables.organizations.find((o) => o.slug === slug)!;
  const sum = (rows: Row[], f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0);
  const cents = (n: number) => Math.round(n * 100);

  beforeAll(async () => {
    await refreshUniversalDemo(mem.client, { now, computePayroll: computePayrollForOrg });
  });

  it('every stored pay run equals the live compute, so review shows no changes', async () => {
    const runs = mem.tables.payroll_runs;
    expect(runs.map((r) => r.status).sort()).toEqual(['approved', 'pending_approval']);
    for (const run of runs) {
      const live = await computePayrollForOrg(run.organization_id, run.period_start, run.period_end, mem.client);
      expect(diffPayrollRun(run.snapshot, live).changes).toEqual([]);
      expect(run.snapshot.length).toBeGreaterThan(0);
      expect(sum(run.snapshot, (e) => e.breakdown.tipAmount)).toBeGreaterThan(0);
      // Same detail the app freezes: nights and the pool behind them.
      expect(run.snapshot.every((e: Row) => e.shifts.length > 0 && e.tipContext.length > 0)).toBe(true);
      const hours = mem.tables.employee_shifts.filter((s) => s.organization_id === run.organization_id && s.shift_date >= run.period_start && s.shift_date <= run.period_end);
      expect(sum(run.snapshot, (e) => e.totalHours)).toBeCloseTo(sum(hours, (s) => s.regular_hours + s.overtime_hours), 2);
      expect(new Date(`${run.period_start}T12:00:00Z`).getUTCDay()).toBe(1);
      expect(run.period_end).toBe(addDays(run.period_start, 6));
      expect(run.period_end < today).toBe(true);
    }
    for (const p of mem.tables.payroll_payouts) {
      const run = runs.find((r) => r.organization_id === p.organization_id)!;
      const entry = run.snapshot.find((e: Row) => e.employeeId === p.employee_id);
      expect(p.amount_paid).toBeGreaterThan(0);
      expect(p.amount_paid).toBeLessThan(entry.totalCompensation);
    }
  });

  it.each(slugs)('%s: every past night has a report, none today', (slug) => {
    const dates = of('z_report_days', slug).map((r) => r.report_date).sort();
    const want: string[] = [];
    for (let d = dates[0]; d < today; d = addDays(d, 1)) want.push(d);
    expect(dates).toEqual(want);
    expect(dates.length).toBeGreaterThanOrEqual(60);
  });

  it.each(slugs)('%s: last night is not far below the average of the 13 before', (slug) => {
    const nights = of('z_report_days', slug).sort((a, b) => b.report_date.localeCompare(a.report_date)).slice(0, 14);
    const avg = sum(nights.slice(1), (n) => n.total_sales) / 13;
    expect(nights[0].total_sales).toBeGreaterThanOrEqual(avg * 0.95);
  });

  it.each(slugs)('%s: item sales add up to each night to the cent', (slug) => {
    const lines = of('pos_item_sales', slug);
    for (const n of of('z_report_days', slug)) {
      const day = lines.filter((l) => l.sale_date === n.report_date);
      expect(cents(sum(day, (l) => l.net_sales))).toBe(cents(n.total_sales));
      expect(day.every((l) => Number.isInteger(l.qty_sold) && l.qty_sold > 0)).toBe(true);
    }
    const names = new Set(of('inventory_items', slug).map((i) => i.name.toLowerCase()));
    expect(lines.every((l) => names.has(l.match_key))).toBe(true);
  });

  it.each(slugs)('%s: POS stock usage matches what sold, in stock units', (slug) => {
    const items = new Map(of('inventory_items', slug).map((i) => [i.id, i]));
    const used = of('usage_logs', slug).filter((l) => l.reason === 'pos_sale');
    expect(used.length).toBeGreaterThan(0);
    const lines = of('pos_item_sales', slug);
    for (const u of used) {
      const it = items.get(u.item_id)!;
      const line = lines.find((l) => l.sale_date === u.logged_at.slice(0, 10) && l.match_key === it.name.toLowerCase())!;
      const per = unitsPerSale({ bottleSizeMl: it.bottle_size_ml, pourSizeOz: it.pour_size_oz }, { orgPourOz: 1.5 });
      expect(u.quantity).toBeCloseTo(line.qty_sold * per, 3);
    }
  });

  it.each(slugs)('%s: no screen reads past the 1,000 row limit', (slug) => {
    const since = (n: number) => addDays(today, -n);
    expect(of('pos_item_sales', slug).filter((l) => l.sale_date >= since(31)).length).toBeLessThan(1000);
    expect(of('usage_logs', slug).filter((l) => l.logged_at >= since(90)).length).toBeLessThan(1000);
    expect(of('employee_shifts', slug).length).toBeLessThan(1000);
  });

  it.each(slugs)('%s: pour cost is 18 to 24 percent over every Books range', (slug) => {
    const items = new Map(of('inventory_items', slug).map((i) => [i.id, i]));
    const catType = new Map(of('inventory_categories', slug).map((c) => [c.id, c.cost_type as CostType]));
    const typeOf = (l: Row) => catType.get(items.get(l.item_id)!.category_id)!;
    const monthStart = `${today.slice(0, 7)}-01`;
    for (const start of [`${today.slice(0, 4)}-01-01`, addDays(today, -89), addDays(today, -29), monthStart]) {
      const logs = of('usage_logs', slug).filter((l) => l.reason === 'delivery' && l.logged_at.slice(0, 10) >= start && l.logged_at.slice(0, 10) <= today);
      expect(logs.every((l) => l.unit_cost > 0 && l.shipment_id)).toBe(true);
      const usage: CostedUsage[] = logs.map((l) => ({ costType: typeOf(l), value: l.quantity * l.unit_cost }));
      for (const s of of('inventory_shipments', slug)) {
        const mine = logs.filter((l) => l.shipment_id === s.id);
        if (!mine.length) continue;
        const shares = allocateShipmentCharges(
          mine.map((l) => ({ costType: typeOf(l), lineTotal: l.quantity * l.unit_cost })),
          { freight: s.freight, tax: s.tax, otherCharges: s.other_charges },
        );
        shares.byLine.forEach((value, i) => usage.push({ costType: typeOf(mine[i]), value }));
      }
      const days = of('z_report_days', slug).filter((d) => d.report_date >= start);
      const revenue = splitRevenue(sum(days, (d) => d.total_sales), salesTaxFromSettings(orgOf(slug).bar_settings)).net;
      const pnl = buildProfitAndLoss(revenue, summariseCosts(usage, []), 0, 0);
      expect(pnl.pourCostPct, `pour cost from ${start}`).toBeGreaterThanOrEqual(18);
      expect(pnl.pourCostPct, `pour cost from ${start}`).toBeLessThanOrEqual(24);
    }
  });

  it.each(slugs)('%s: the bar keeps a believable profit, and no expense is dated ahead', (slug) => {
    const start = of('z_report_days', slug).map((r) => r.report_date).sort()[0];
    const expenses = of('operating_expenses', slug);
    expect(expenses.every((e) => e.expense_date <= today)).toBe(true);
    const revenue = sum(of('z_report_days', slug), (d) => d.total_sales);
    const spent = sum(expenses.filter((e) => e.expense_date >= start), (e) => e.amount);
    expect(spent / revenue).toBeGreaterThan(0.15);
    expect(spent / revenue).toBeLessThan(0.45);
  });

  it.each(slugs)('%s: POS reads as connected a day after the refresh, checklist done', (slug) => {
    const o = orgOf(slug);
    expect(o.pos_config.agent_token).toBeUndefined();
    expect(assessSyncHealth(o.pos_config, o.pos_provider, new Date(now.getTime() + 23 * 3600e3)).status).toBe('healthy');
    const list = buildChecklist({ posProvider: o.pos_provider, posConfig: o.pos_config, employeeCount: 4, itemCount: 30, liveZCount: 7 });
    expect(list.allDone).toBe(true);
  });

  it('the shared visitor has a human name, never the raw address on screen', () => {
    expect(mem.users[0].user_metadata.full_name).toBe(UNIVERSAL_DISPLAY_NAME);
    expect(demoDisplayEmail('shared-visitor@demo.example')).toBe(UNIVERSAL_DISPLAY_NAME);
    expect(demoDisplayEmail('owner@bar.com')).toBe('owner@bar.com');
  });
});
