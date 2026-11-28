/**
 * Who on a pay run has actually been handed their money.
 *
 * Payroll computes what is OWED; nothing until now recorded what was PAID. The
 * two are different questions and they drift apart in the obvious way — an
 * owner cuts six of eight cheques on Friday, comes back Monday, and the run
 * looks identical to the one they had not started.
 *
 * A payout is a LEDGER — an employee can have any number of payments against a
 * period, each an advance against a chosen set of days — and "unpaid" is
 * simply an empty list, never a status flag that can go stale against the run.
 *
 * The figure stored on each row is what was handed over at the time. It is NOT
 * re-read from the live recompute, because a shift corrected after the fact
 * must not silently rewrite history: the point of keeping it is being able to
 * see that the two disagree.
 */

import { centsToDollars, sumCents, toCents } from '../pos/money.ts';

export type PayoutMethod = 'cash' | 'direct_deposit' | 'check' | 'other';

export const PAYOUT_METHODS: readonly PayoutMethod[] = [
  'cash',
  'direct_deposit',
  'check',
  'other',
] as const;

export const PAYOUT_METHOD_LABEL: Record<PayoutMethod, string> = {
  cash:           'Cash',
  direct_deposit: 'Direct deposit',
  check:          'Check',
  other:          'Other',
};

export type Payout = {
  /** Row id. A ledger needs it: undo now targets one payment, not a period. */
  id:         string;
  employeeId: string;
  method:     PayoutMethod;
  amountPaid: number;
  paidAt:     string;
  /**
   * The days this amount was computed from, or null for the whole period.
   *
   * A receipt, never state. Days are not settled by being paid for — see the
   * design doc for why settling them underpays anybody whose later shifts push
   * their week past forty hours.
   */
  coversDays: string[] | null;
};

/** Only the two fields the summary needs, so callers need not pass whole rows. */
export type PayableEntry = {
  employeeId:        string;
  totalCompensation: number;
};

export type PayoutSummary = {
  /** People whose payments cover what the run says they are owed. */
  paidCount:   number;
  /** People on the run, paid or not. The denominator. */
  totalCount:  number;
  /** Sum of `totalCompensation` for everyone on the run. */
  total:       number;
  /** What is still to hand over: the unpaid BALANCE, not the whole figure. */
  outstanding: number;
  /**
   * Money already handed to people who are not yet fully paid.
   *
   * Without it the screen reads as though nothing has moved when in fact an
   * owner has been paying advances all week.
   */
  advancedTotal: number;
  /** True only when there is somebody to pay and nobody is left. */
  allPaid:     boolean;
};

/**
 * A balance this small is not owed. Payments are rounded to the cent, so a
 * compensation figure carrying float residue (1234.564 paid as 1234.56) leaves
 * a few thousandths that are not money. Both the summary and the bulk planner
 * use this one number: with separate literals they disagreed, and the payout
 * bar read "5 of 7, still owed $0.01" while the Pay dialog said all 7 were settled.
 */
export const SETTLED_WITHIN = 0.005;

/** One figure as it is paid: to the cent, rounded the one way the ledger is. */
export function toPay(amount: number): number {
  return centsToDollars(toCents(amount));
}

/**
 * Every run total on every screen. Each figure is rounded FIRST, then added:
 * people are paid per person, so rounding the sum instead can print a total a
 * cent away from what the rows add to and what gets written.
 */
export function sumPay(amounts: readonly number[]): number {
  return centsToDollars(sumCents(amounts.map(toCents)));
}

/** What somebody has been handed for a period. Zero when nothing is recorded. */
export function totalPaidTo(payouts: readonly Payout[] | undefined): number {
  return (payouts ?? []).reduce((sum, p) => sum + p.amountPaid, 0);
}

/**
 * How far through paying out this period the bar is.
 *
 * `outstanding` is the unpaid BALANCE — the live figure minus what has already
 * been handed over — not the whole figure for anybody not yet finished. Under
 * the old one-row model those were the same number; with advances they are not,
 * and using the old rule would overstate the cash still needed by every advance
 * already paid.
 *
 * Overpayment clamps to zero rather than subtracting from somebody else's
 * balance. It happens when a run is recomputed downward after a payment, and
 * the payments list is where it should be visible, not here.
 *
 * Payouts for people no longer on the run are ignored, so `paidCount` can never
 * exceed `totalCount`.
 */
export function summarizePayouts(
  entries: readonly PayableEntry[],
  payoutsByEmployee: ReadonlyMap<string, readonly Payout[]>,
): PayoutSummary {
  let paidCount = 0;
  const owed: number[] = [];
  const advances: number[] = [];

  for (const entry of entries) {
    const paidSoFar = totalPaidTo(payoutsByEmployee.get(entry.employeeId));
    const balance = entry.totalCompensation - paidSoFar;

    if (balance <= SETTLED_WITHIN) {
      paidCount += 1;
    } else {
      owed.push(balance);
      // Only counted for the not-yet-finished: this figure answers "how much
      // have I already put out against what is still open".
      advances.push(paidSoFar);
    }
  }

  return {
    paidCount,
    totalCount: entries.length,
    total: sumPay(entries.map((e) => e.totalCompensation)),
    outstanding: sumPay(owed),
    advancedTotal: sumPay(advances),
    allPaid: entries.length > 0 && paidCount === entries.length,
  };
}

/**
 * What may still be advanced to somebody this period.
 *
 * The ceiling is total EARNED against total PAID, not the value of whichever
 * days are ticked. Days propose an amount; this decides whether the pot has
 * room. Capping against the ticked days asks a per-day question in a model that
 * deliberately has no per-day balances — it would offer somebody $60 of a $300
 * request because an earlier advance had "used up" days they had not worked yet.
 *
 * Never negative: the app cannot claw money back, so an overpayment allows no
 * further advance rather than implying a debt.
 */
export function remainingAdvanceCapacity(
  earnedSoFarThisPeriod: number,
  alreadyPaidThisPeriod: number,
): number {
  return Math.max(0, earnedSoFarThisPeriod - alreadyPaidThisPeriod);
}

/** One person's share of a settle-everyone, as the dialog lists it and the action writes it. */
export type BulkPayoutLine = {
  employeeId:   string;
  employeeName: string;
  /** The BALANCE being handed over now, never the period total. */
  amount:       number;
  /** What they had already received this period. Shown so the balance is explicable. */
  alreadyPaid:  number;
};

/** Somebody the plan deliberately will not pay, and why. */
export type BulkPayoutSkip = {
  employeeId:   string;
  employeeName: string;
  reason:       'already-paid' | 'over-cap';
  /** Present for 'over-cap': what capacity remained. */
  available?:   number;
};

export type BulkPayoutPlan = {
  lines:   BulkPayoutLine[];
  skipped: BulkPayoutSkip[];
  total:   number;
};

/** Everything the plan needs about one person. Name included so skips can be reported. */
export type BulkPayableEntry = PayableEntry & { employeeName: string };

/**
 * Who gets paid, how much, and who does not — for "pay everyone at once".
 *
 * Pure and separate from the write for the reason the rest of this file is:
 * the arithmetic deciding that money moves is the part worth being able to
 * test without a database, and it is the part a reviewer should be able to
 * read in one sitting.
 *
 * THREE RULES, all of them inherited rather than invented, so the bulk path
 * cannot disagree with the per-person one:
 *
 *   • Pay the BALANCE, never the period total. Someone who drew a $300 advance
 *     on Tuesday is owed the rest, and handing them the full figure would pay
 *     that advance a second time.
 *   • Anyone already square is skipped, not paid zero. A zero-amount ledger row
 *     is a payment that did not happen, and it would show up in their payments
 *     list forever as though it had.
 *   • The cap is `remainingAdvanceCapacity` — the same function markPaid uses,
 *     fed from the same overlapping-payout read. A bulk write that applied a
 *     looser rule than the single write would be a way around the cap, which
 *     exists because this app cannot claw money back.
 *
 * `alreadyPaidByEmployee` MUST be built from `loadPayoutsOverlapping`, not from
 * the exact-period `loadPayouts` the table renders. An advance recorded while
 * the screen was on the week view is invisible to a month-view exact match, and
 * paying "the balance" against a total that ignored it is the double payment
 * the overlap read exists to prevent.
 */
export function planBulkPayout(
  entries: readonly BulkPayableEntry[],
  alreadyPaidByEmployee: ReadonlyMap<string, number>,
): BulkPayoutPlan {
  const lines: BulkPayoutLine[] = [];
  const skipped: BulkPayoutSkip[] = [];

  for (const entry of entries) {
    const alreadyPaid = alreadyPaidByEmployee.get(entry.employeeId) ?? 0;
    const balance = entry.totalCompensation - alreadyPaid;

    // Square, or overpaid by a downward recompute. Either way nothing is owed
    // and nothing should be written.
    if (balance <= SETTLED_WITHIN) {
      skipped.push({
        employeeId: entry.employeeId, employeeName: entry.employeeName,
        reason: 'already-paid',
      });
      continue;
    }

    // Belt and braces: with balance derived from the same two numbers the cap
    // compares, this cannot currently fire. It stays because the cap is the
    // rule and the balance is a convenience — if a future change lets the two
    // diverge, this refuses rather than quietly overpaying, and names who.
    const capacity = remainingAdvanceCapacity(entry.totalCompensation, alreadyPaid);
    if (balance > capacity + SETTLED_WITHIN) {
      skipped.push({
        employeeId: entry.employeeId, employeeName: entry.employeeName,
        reason: 'over-cap', available: capacity,
      });
      continue;
    }

    // Rounded at the boundary, once. Cents that only exist in float are not
    // money, and NUMERIC(12,2) would round them on the way in anyway — doing it
    // here means the dialog's total is the total that gets written.
    lines.push({
      employeeId:   entry.employeeId,
      employeeName: entry.employeeName,
      amount:       toPay(balance),
      alreadyPaid,
    });
  }

  return {
    lines,
    skipped,
    total: sumPay(lines.map((l) => l.amount)),
  };
}

/** Narrows a value off the wire — the column is CHECK-constrained, the type is not. */
export function isPayoutMethod(value: unknown): value is PayoutMethod {
  return typeof value === 'string' && (PAYOUT_METHODS as readonly string[]).includes(value);
}
