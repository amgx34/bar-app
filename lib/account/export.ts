import { EXPORT_TABLES, type TableRule } from './deletion-plan';
import { toCsv } from './csv';
import { isMissingTable } from '@/lib/pos/credentials';

type Row = Record<string, unknown>;

/** One page of `table` where `column` is in `values`, ordered by id. */
export type ExportReader = (table: string, column: string, values: string[], from: number, to: number) =>
  PromiseLike<{ data: unknown[] | null; error: { code?: string; message: string } | null }>;

export type TableReport = { table: string; status: 'ok' | 'not-set-up' | 'failed'; rows: number };

const PAGE = 1000;
const CHUNK = 200;

type Outcome = { report: TableReport; rows: Row[] };

/**
 * One CSV per table for one bar. Pure apart from the reader.
 *
 * The reader may be a service-role client, so tenancy is enforced here twice: by
 * the filter asked for, and by dropping any returned row that does not match it.
 * A child table with no organization_id is read only by ids of parent rows that
 * passed that check. A table that could not be read gets no CSV, only a line in
 * the report, so an empty file always means the bar has no rows.
 */
export async function collectExport(orgId: string, read: ExportReader, rules: TableRule[] = EXPORT_TABLES) {
  const cache = new Map<string, Promise<Outcome>>();

  async function load(rule: TableRule): Promise<Outcome> {
    const fail = (status: 'not-set-up' | 'failed'): Outcome => ({ report: { table: rule.table, status, rows: 0 }, rows: [] });
    let column = 'organization_id';
    let values = [orgId];
    if (rule.via === 'parent') {
      // Resolved on demand: the table list is in deletion order, children first.
      const parentRule = rules.find((r) => r.table === rule.parent);
      if (!parentRule) return fail('failed');
      const parent = await get(parentRule);
      if (parent.report.status !== 'ok') return fail(parent.report.status);
      column = rule.parentKey!;
      values = parent.rows.map((r) => String(r.id));
    }
    const allowed = new Set(values);
    const rows: Row[] = [];
    try {
      for (let i = 0; i < values.length; i += CHUNK) {
        const chunk = values.slice(i, i + CHUNK);
        for (let from = 0; ; from += PAGE) {
          const { data, error } = await read(rule.table, column, chunk, from, from + PAGE - 1);
          if (error) {
            if (isMissingTable(error)) return fail('not-set-up');
            console.error('[account] export read failed', { orgId, table: rule.table, message: error.message });
            return fail('failed');
          }
          const page = (data ?? []) as Row[];
          rows.push(...page.filter((r) => allowed.has(String(r[column]))));
          if (page.length < PAGE) break;
        }
      }
    } catch (e) {
      console.error('[account] export read threw', { orgId, table: rule.table, message: e instanceof Error ? e.message : e });
      return fail('failed');
    }
    return { report: { table: rule.table, status: 'ok', rows: rows.length }, rows };
  }

  function get(rule: TableRule) {
    let hit = cache.get(rule.table);
    if (!hit) cache.set(rule.table, (hit = load(rule)));
    return hit;
  }

  const files: { name: string; data: string }[] = [];
  const report: TableReport[] = [];
  for (const rule of rules) {
    const outcome = await get(rule);
    report.push(outcome.report);
    if (outcome.report.status === 'ok') files.push({ name: `${rule.table}.csv`, data: toCsv(outcome.rows) });
  }
  return { files, report };
}

export function exportReadme(orgName: string, now: Date, report: TableReport[]): string {
  const failed = report.some((r) => r.status === 'failed');
  const line = (r: TableReport) =>
    r.status === 'ok' ? `${r.table}: ${r.rows} ${r.rows === 1 ? 'row' : 'rows'}`
      : r.status === 'not-set-up' ? `${r.table}: not set up`
        : `${r.table}: could not be read`;
  return [
    `Rail export for ${orgName}`,
    `Created ${now.toISOString()}`,
    ...(failed ? ['', 'THIS EXPORT IS INCOMPLETE. The tables marked "could not be read" are missing. Download it again, and contact support if it keeps happening.'] : []),
    '',
    'One CSV per table. Money columns are in the units the app stores them.',
    'A table marked "not set up" is a feature this account does not use yet, so it has no file.',
    'Not included: bank account details, POS credentials, push devices, alerts, sign-in records.',
    '',
    ...report.map(line),
    '',
  ].join('\n');
}
