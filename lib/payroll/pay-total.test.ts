import { describe, it, expect } from 'vitest';
import { planBulkPayout, summarizePayouts, type Payout } from './payouts';
import { approvedTotal } from './approved-view';
import { diffPayrollRun } from './run-diff';

// Three people each carrying a fraction of a cent: the rows read 100.01 and add
// to 300.03, while the unrounded sum (300.018) reads 300.02.
const staff = ['a', 'b', 'c'].map((id) => ({
  employeeId: id, employeeName: id, totalHours: 5, totalCompensation: 100.006,
}));

describe('a run total is the sum of the cents each person is paid', () => {
  it('"still owed" and the period total match the Pay remaining total', () => {
    const plan = planBulkPayout(staff, new Map());
    const summary = summarizePayouts(staff, new Map());
    expect(plan.total).toBe(300.03);
    expect(summary.outstanding).toBe(300.03);
    expect(summary.total).toBe(300.03);
  });

  it('still matches once somebody has had an advance', () => {
    const advance: Payout = {
      id: 'p', employeeId: 'a', method: 'cash', amountPaid: 40,
      paidAt: '2026-11-20T00:00:00Z', coversDays: null,
    };
    const plan = planBulkPayout(staff, new Map([['a', 40]]));
    expect(plan.total).toBe(260.03);
    expect(summarizePayouts(staff, new Map([['a', [advance]]])).outstanding).toBe(260.03);
  });

  it('reads zero owed after writing exactly the planned lines', () => {
    const written = new Map(planBulkPayout(staff, new Map()).lines.map((l) => [l.employeeId, [{
      id: l.employeeId, employeeId: l.employeeId, method: 'cash' as const,
      amountPaid: l.amount, paidAt: '2026-11-20T00:00:00Z', coversDays: null,
    }]]));
    expect(summarizePayouts(staff, written)).toMatchObject({ outstanding: 0, allPaid: true });
  });

  it('the frozen run and the review diff total the same way', () => {
    expect(approvedTotal(staff)).toBe(300.03);
    expect(diffPayrollRun(staff, staff)).toMatchObject({ payBefore: 300.03, payAfter: 300.03 });
  });
});
