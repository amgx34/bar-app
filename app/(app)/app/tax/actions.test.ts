import { describe, it, expect, vi } from 'vitest';

const rows = [
  { id: 'w',  tax_classification: 'w2' },
  { id: 'c',  tax_classification: 'contractor_1099' },
  { id: 'u',  tax_classification: null },
];

vi.mock('@/lib/org', () => ({ getCurrentOrg: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));
vi.mock('../payroll/_shared', () => ({ loadEmployees: async () => rows }));
// 'gone' has pay but no employee row: it must not fall off the forms.
vi.mock('../payroll/actions', () => ({
  computePayroll: async () => ['w', 'c', 'u', 'gone'].map((employeeId) => ({ employeeId })),
}));

describe('getYearlyPayrollData', () => {
  it('puts each worker on one form: 1099 only when recorded, everyone else W-2', async () => {
    const { getYearlyPayrollData } = await import('./actions');
    const data = await getYearlyPayrollData(2026);
    expect(data.w2?.map((e) => e.employeeId)).toEqual(['w', 'u', 'gone']);
    expect(data.contractors?.map((e) => e.employeeId)).toEqual(['c']);
  });
});
