/**
 * Did the night's drawer tie out? Night level only, never per person.
 *
 * Expected in the drawer = cash sales less cash tips paid out of it (the same
 * figure the payroll tips card shows). NULL cash sales means the POS did not
 * send the split, which is "cannot say", never "balanced".
 */
export type TieOutInput = {
  cashSales: number | null;
  cardSales?: number | null;
  cashTips: number;
  /** True once a person entered the jar count. Omitted means "treat the figure as real". */
  cashTipsCounted?: boolean;
  ccTips: number;
  countedCash: number | null;
  tipsPaidOut?: number | null;
  /** False when nothing at all is stored for the night. */
  hasZReport?: boolean;
  totalSales?: number;
};

export type TieOut = {
  state: 'balanced' | 'over' | 'short' | 'cannot-tie-out';
  reason: 'no-report' | 'no-cash-split' | 'no-count' | 'tips-not-entered' | null;
  expected: number | null;
  /** Counted less expected, in dollars. Positive is over. Null unless tied out. */
  gap: number | null;
  tipsOwed: number;
  /** False on a night with no report and no tips: the zero is absence, not a figure. */
  tipsKnown: boolean;
  tipsUnpaid: number | null;
};

// Same half-cent tolerance as the payout overdraw check in lib/payroll/adjustments.ts.
const HALF_CENT = 0.005;
const cents = (n: number) => Math.round(n * 100) / 100;

export function tieOut(i: TieOutInput): TieOut {
  const tipsOwed = cents(i.cashTips + i.ccTips);
  const tipsUnpaid = i.tipsPaidOut == null ? null : cents(tipsOwed - i.tipsPaidOut);
  // A row can exist with only hand-entered cash tips, before the report arrives.
  const noReport = i.hasZReport === false || (i.cashSales === null && i.totalSales === 0);
  const common = { tipsOwed, tipsUnpaid, tipsKnown: !noReport || tipsOwed > 0 };

  if (noReport) {
    return { state: 'cannot-tie-out', reason: 'no-report', expected: null, gap: null, ...common };
  }

  if (i.cashSales === null) {
    return { state: 'cannot-tie-out', reason: 'no-cash-split', expected: null, gap: null, ...common };
  }
  // 2Touch reports 0 cash tips for nearly every bar, but those tips left the
  // drawer, so expected would be too high and a right count would read short.
  if (i.cashTipsCounted === false && i.cashTips === 0) {
    return { state: 'cannot-tie-out', reason: 'tips-not-entered', expected: null, gap: null, ...common };
  }
  const expected = cents(i.cashSales - i.cashTips);
  if (i.countedCash === null) {
    return { state: 'cannot-tie-out', reason: 'no-count', expected, gap: null, ...common };
  }
  const raw = i.countedCash - expected;
  if (Math.abs(raw) <= HALF_CENT) return { state: 'balanced', reason: null, expected, gap: 0, ...common };
  return { state: raw > 0 ? 'over' : 'short', reason: null, expected, gap: cents(raw), ...common };
}
