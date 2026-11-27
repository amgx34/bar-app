import { describe, it, expect } from 'vitest';
import { collectExport, exportReadme, type ExportReader } from './export';
import { EXPORT_TABLES, type TableRule } from './deletion-plan';

const ORG = 'org-a';
const rules: TableRule[] = [
  // Deletion order, as in the real list: the child comes BEFORE its parent.
  { table: 'weigh_report_items', via: 'parent', parent: 'weigh_reports', parentKey: 'weigh_report_id' },
  { table: 'weigh_reports', via: 'org' },
  { table: 'inventory_items', via: 'org' },
];

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {
  weigh_reports: [{ id: 'w1', organization_id: ORG }, { id: 'w2', organization_id: 'org-b' }],
  weigh_report_items: [{ id: 'i1', weigh_report_id: 'w1' }, { id: 'i2', weigh_report_id: 'w2' }],
  inventory_items: [{ id: 'x', organization_id: ORG }, { id: 'y', organization_id: 'org-b' }],
};
const reader = (errors: Record<string, { code?: string; message: string }> = {}): ExportReader =>
  async (table, column, values, from, to) =>
    errors[table]
      ? { data: null, error: errors[table] }
      : { data: (db[table] ?? []).filter((r) => values.includes(String(r[column]))).slice(from, to + 1), error: null };

const csv = (r: Awaited<ReturnType<typeof collectExport>>, t: string) => r.files.find((f) => f.name === `${t}.csv`)?.data;

describe('collectExport', () => {
  it('fills a child table listed before its parent, with only this bar rows', async () => {
    const r = await collectExport(ORG, reader(), rules);
    expect(csv(r, 'weigh_report_items')).toContain('i1');
    expect(csv(r, 'weigh_report_items')).not.toContain('i2');
    expect(csv(r, 'inventory_items')).toContain('x');
    expect(csv(r, 'inventory_items')).not.toContain('org-b');
  });

  it('never keeps another org row even if the reader returns it', async () => {
    const leaky: ExportReader = async (table, _c, _v, from) => ({ data: from === 0 ? db[table] : [], error: null });
    const r = await collectExport(ORG, leaky, rules);
    expect(csv(r, 'inventory_items')).not.toContain('org-b');
    expect(csv(r, 'weigh_reports')).not.toContain('w2');
    expect(csv(r, 'weigh_report_items')).not.toContain('i2');
  });

  it('reads past one page', async () => {
    const many = Array.from({ length: 2500 }, (_, i) => ({ id: `r${i}`, organization_id: ORG }));
    const paged: ExportReader = async (_t, _c, _v, from, to) => ({ data: many.slice(from, to + 1), error: null });
    const r = await collectExport(ORG, paged, [{ table: 'inventory_items', via: 'org' }]);
    expect(r.report[0]).toMatchObject({ status: 'ok', rows: 2500 });
  });

  it('reports a missing table as not set up, without the raw database text', async () => {
    const r = await collectExport(ORG, reader({
      inventory_items: { code: 'PGRST205', message: "Could not find the table 'public.inventory_items' in the schema cache" },
    }), rules);
    expect(r.report.find((x) => x.table === 'inventory_items')?.status).toBe('not-set-up');
    expect(csv(r, 'inventory_items')).toBeUndefined();
    const readme = exportReadme('My Bar', new Date(0), r.report);
    expect(readme).toContain('inventory_items: not set up');
    expect(readme).not.toMatch(/Could not find the table|schema cache|INCOMPLETE/);
  });

  it('a failed query is reported, writes no empty file, and fails its child too', async () => {
    const r = await collectExport(ORG, reader({ weigh_reports: { code: '42501', message: 'permission denied' } }), rules);
    for (const t of ['weigh_reports', 'weigh_report_items']) {
      expect(r.report.find((x) => x.table === t)?.status).toBe('failed');
      expect(csv(r, t)).toBeUndefined();
    }
    const readme = exportReadme('My Bar', new Date(0), r.report);
    expect(readme).toContain('INCOMPLETE');
    expect(readme).toContain('weigh_report_items: could not be read');
    expect(readme).not.toContain('permission denied');
  });

  it('states the row count of every table, so an empty file is never unexplained', async () => {
    const r = await collectExport('org-none', reader(), rules);
    const readme = exportReadme('My Bar', new Date(0), r.report);
    expect(readme).toContain('inventory_items: 0 rows');
    expect(readme).toContain('weigh_report_items: 0 rows');
  });

  it('covers every export table exactly once', async () => {
    const r = await collectExport(ORG, async () => ({ data: [], error: null }));
    expect(r.report.map((x) => x.table).sort()).toEqual(EXPORT_TABLES.map((t) => t.table).sort());
  });
});
