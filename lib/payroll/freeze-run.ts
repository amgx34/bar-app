/**
 * The rows behind a frozen pay run: totals, breakdown, the nights behind the
 * hours and the pool on each. The one builder for `payroll_runs.snapshot`, used
 * by the approval actions and by the sample bar seed. Not a server action.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PayrollEntry } from '../../app/(app)/app/payroll/actions';
import type { SnapshotEntry, ShiftNight, TipNight } from './run-diff.ts';
import { snapshotWithholding, type RunWithholding } from './tax/run.ts';

export async function freezeEntries(
  supabase: SupabaseClient,
  orgId: string,
  periodStart: string,
  periodEnd: string,
  entries: PayrollEntry[],
  withholding: RunWithholding,
): Promise<SnapshotEntry[]> {
  const [{ data: shiftRows }, { data: tipDays }] = await Promise.all([
    supabase
      .from('employee_shifts')
      .select('employee_id, shift_date, regular_hours, overtime_hours, is_opener')
      .eq('organization_id', orgId)
      .gte('shift_date', periodStart)
      .lte('shift_date', periodEnd),
    supabase
      .from('z_report_days')
      .select('report_date, cash_tips, cc_tips')
      .eq('organization_id', orgId)
      .gte('report_date', periodStart)
      .lte('report_date', periodEnd),
  ]);

  const shiftsByEmployee = new Map<string, ShiftNight[]>();
  for (const r of shiftRows ?? []) {
    const list = shiftsByEmployee.get(r.employee_id as string) ?? [];
    list.push({
      date:     r.shift_date as string,
      hours:    (Number(r.regular_hours) || 0) + (Number(r.overtime_hours) || 0),
      isOpener: Boolean(r.is_opener),
    });
    shiftsByEmployee.set(r.employee_id as string, list);
  }
  for (const list of shiftsByEmployee.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
  }

  // A NULL tip column is nothing here rather than a reason to drop the night —
  // the same reading as lib/pos/tip-rate.ts.
  const poolByDate = new Map<string, number>(
    (tipDays ?? []).map((d) => [
      d.report_date as string,
      (Number(d.cash_tips) || 0) + (Number(d.cc_tips) || 0),
    ]),
  );

  return entries.map((e) => {
    const shifts = shiftsByEmployee.get(e.employeeId) ?? [];
    return {
      employeeId:        e.employeeId,
      employeeName:      e.employeeName,
      totalHours:        e.totalHours,
      totalCompensation: e.totalCompensation,
      breakdown: {
        role:                e.role,
        regularHours:        e.regularHours,
        overtimeHours:       e.overtimeHours,
        hourlyRate:          e.hourlyRate,
        regularPay:          e.regularPay,
        overtimePay:         e.overtimePay,
        tipAmount:           e.tipAmount,
        tipsPerHour:         e.tipsPerHour,
        effectiveHourlyRate: e.effectiveHourlyRate,
        payType:             e.payType,
      },
      shifts,
      // Only the nights this person actually worked. The pool on a night they
      // were not in the building is not context, it is the bar's takings.
      tipContext: shifts
        .filter((s) => poolByDate.has(s.date))
        .map((s) => ({ date: s.date, poolTotal: poolByDate.get(s.date) as number } as TipNight)),
      ...snapshotWithholding(withholding, e.employeeId),
    };
  });
}
