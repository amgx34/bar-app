/* eslint-disable @typescript-eslint/no-explicit-any -- one table over many action shapes */
// A thrown server-action error is masked in a production build, so every sample-bar refusal is RETURNED.
import { describe, it, expect, vi } from 'vitest';

const m = vi.hoisted(() => ({ admin: vi.fn(), server: vi.fn(), org: vi.fn(), groq: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-rail-demo': '1' }), cookies: async () => ({}) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: m.admin, createSeedAdminClient: m.admin }));
vi.mock('@/lib/supabase/server', () => ({ createClient: m.server }));
vi.mock('@/lib/org', () => ({ getCurrentOrg: m.org, getAuthUser: m.org, CURRENT_ORG_COOKIE: 'current_org_id' }));
vi.mock('groq-sdk', () => ({ default: class { chat = { completions: { create: m.groq } }; } }));

import { DEMO_REFUSAL } from './write-guard';
import { isRefused } from './refused';

const A = '@/app/(app)/app';
const cases: [string, string, unknown[]][] = [
  ['count save', `${A}/inventory/count/actions#saveCount`, [[]]],
  ['send order', `${A}/reps/actions#sendRepOrder`, ['r', {}]],
  ['staff sign-up', '@/app/(auth)/join/actions#claimEmployeeAccount', ['a@b.co', 'pw', 'c', 'n']],
  ['hide the checklist', `${A}/dashboard/actions#dismissOnboarding`, [{ error: null }]],
  ['notification preference', `${A}/actions/notifications#setNotificationPreference`, ['inventory.low_stock', false]],
  ['mark all alerts read', `${A}/actions/notifications#markAllNotificationsRead`, []],
  ['mark one alert read', `${A}/actions/notifications#markNotificationRead`, ['n']],
  ['dismiss alert', `${A}/actions/notifications#deleteNotification`, ['n']],
  ['remove device', `${A}/actions/notifications#revokeDevice`, ['d']],
  ['mark all messages read', `${A}/actions/messages#markAllMessagesRead`, []],
  ['mark one message read', `${A}/actions/messages#markMessageRead`, ['n']],
  ['delete message', `${A}/actions/messages#deleteMessage`, ['n']],
  ['approve reply', `${A}/actions/messages#approveOrderReply`, ['n']],
  ['deny reply', `${A}/actions/messages#denyOrderReply`, ['n']],
  ['add item', `${A}/inventory/actions#createItem`, [{}]],
  ['edit item', `${A}/inventory/actions#updateItem`, ['i', {}]],
  ['AI import read', `${A}/inventory/actions#parseInventoryForImport`, ['text']],
  ['AI import save', `${A}/inventory/actions#importInventoryItems`, [[], 'set']],
  ['read invoice', `${A}/inventory/shipment-actions#parseShipmentText`, ['text']],
  ['post shipment', `${A}/inventory/shipment-actions#postShipment`, [{}]],
  ['void shipment', `${A}/inventory/shipment-actions#voidShipment`, ['s']],
  ['AI shifts', '@/lib/ai-parsers/parse-shifts-with-ai#parseShiftsWithAI', ['text']],
  ['AI Z report', '@/lib/ai-parsers/parse-z-report-with-ai#parseZReportWithAI', ['text']],
  ['save shifts', `${A}/payroll/actions#saveEmployeeShifts`, [[]]],
  ['save Z report', `${A}/payroll/actions#saveZReportText`, [{}]],
  ['2Touch email check', `${A}/settings/actions#triggerTwoTouchPoll`, []],
  ['payroll submit', `${A}/payroll/approval-actions#submitPayrollForApproval`, ['2026-01-01', '2026-01-07']],
  ['payroll approve', `${A}/payroll/approval-actions#approvePayrollRun`, ['2026-01-01', '2026-01-07']],
  ['payroll send back', `${A}/payroll/approval-actions#requestPayrollChanges`, ['2026-01-01', '2026-01-07', 'x']],
  ['mark paid', `${A}/payroll/payout-actions#markPaid`, [{}]],
  ['pay everyone', `${A}/payroll/payout-actions#markManyPaid`, [{}]],
  ['undo payment', `${A}/payroll/payout-actions#deletePayout`, [{}]],
];

describe('sample-bar refusals', () => {
  it.each(cases)('%s returns the refusal and does nothing else', async (_name, ref, args) => {
    vi.stubEnv('GROQ_API_KEY', 'test-key-never-used');
    const [path, fn] = ref.split('#');
    const mod = (await import(/* @vite-ignore */ path)) as Record<string, (...a: unknown[]) => Promise<any>>;
    const res = await mod[fn](...args);
    // The checklist is a form action with its own {error} state.
    expect(res.error).toBe(DEMO_REFUSAL);
    if (fn !== 'dismissOnboarding') expect(isRefused(res)).toBe(true);
    for (const spy of [m.admin, m.server, m.org, m.groq]) expect(spy).not.toHaveBeenCalled();
  });

  it('isRefused is false for ordinary results', () => {
    for (const r of [undefined, null, [], { ok: false, error: 'x' }, { ok: true }]) expect(isRefused(r)).toBe(false);
  });
});
