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
import { isRefused, unrefused } from './refused';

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
  ['log cash tips', `${A}/payroll/cash-actions#logCashTips`, [{}]],
  ['count the drawer', `${A}/payroll/cash-actions#logCountedCash`, [{}]],
  ['adjust hours', `${A}/payroll/adjust-actions#adjustShiftHours`, [{}]],
  ['move tips', `${A}/payroll/adjust-actions#transferTips`, [{}]],
  ['cash out', `${A}/payroll/adjust-actions#removeTipsFromPool`, [{}]],
  ['set opener', `${A}/payroll/adjust-actions#setOpener`, [{}]],
  ['remove from shift', `${A}/payroll/adjust-actions#removeFromShift`, [{}]],
  ['unlock shift', `${A}/payroll/adjust-actions#revertShiftToPos`, [{}]],
  ['save employee', `${A}/payroll/actions#saveEmployee`, [{}]],
  ['archive employee', `${A}/payroll/actions#archiveEmployee`, ['e']],
  ['restore employee', `${A}/payroll/actions#restoreEmployee`, ['e']],
  ['set all tips', `${A}/payroll/actions#bulkSetTipMode`, ['pool']],
  ['tax setup', `${A}/payroll/tax-settings-actions#saveOrgTaxConfig`, [{}]],
  ['employee tax', `${A}/payroll/tax-settings-actions#saveEmployeeTaxProfile`, ['e', {}]],
  ['approve claim', `${A}/payroll/claim-actions#approveClaim`, ['c', 'e']],
  ['reject claim', `${A}/payroll/claim-actions#rejectClaim`, ['c']],
  ['revoke login', `${A}/payroll/claim-actions#revokeAccount`, ['c']],
  ['direct deposit add', `${A}/payroll/direct-deposit-actions#initiateDirectDeposit`, ['e', {}]],
  ['direct deposit verify', `${A}/payroll/direct-deposit-actions#verifyAndCommit`, ['v', '000000']],
  ['direct deposit remove', `${A}/payroll/direct-deposit-actions#initiateDeleteAccount`, ['e', 'a']],
  ['direct deposit remove verify', `${A}/payroll/direct-deposit-actions#verifyAndDelete`, ['v', '000000']],
  ['banking export', `${A}/payroll/direct-deposit-actions#exportBankingInfoCsv`, []],
  ['admin phone', `${A}/payroll/direct-deposit-actions#saveAdminPhone`, ['+15555550100']],
  ['add expense', `${A}/books/expense-actions#createExpense`, [{}]],
  ['delete expense', `${A}/books/expense-actions#deleteExpense`, ['x']],
  ['deactivate item', `${A}/inventory/actions#deactivateItem`, ['i']],
  ['reactivate item', `${A}/inventory/actions#reactivateItem`, ['i']],
  ['adjust stock', `${A}/inventory/actions#adjustStock`, [{}]],
  ['add category', `${A}/inventory/actions#createCategory`, [{}]],
  ['category cost type', `${A}/inventory/actions#updateCategoryCostType`, ['c', 'supplies']],
  ['category pour', `${A}/inventory/actions#updateCategoryPour`, ['c', 1]],
  ['delete category', `${A}/inventory/actions#deleteCategory`, ['c']],
  ['new weigh report', `${A}/inventory/weigh/actions#createWeighReport`, [{}]],
  ['add bottle', `${A}/inventory/weigh/actions#addWeighItem`, [{}]],
  ['edit bottle', `${A}/inventory/weigh/actions#updateWeighItem`, ['i', {}]],
  ['delete bottle', `${A}/inventory/weigh/actions#deleteWeighItem`, ['i']],
  ['delete weigh report', `${A}/inventory/weigh/actions#deleteWeighReport`, ['r']],
  ['add rep', `${A}/reps/actions#createRep`, [{}]],
  ['edit rep', `${A}/reps/actions#updateRep`, ['r', {}]],
  ['remove rep', `${A}/reps/actions#deleteRep`, ['r']],
  ['general settings', `${A}/settings/actions#updateGeneralInfo`, [{}]],
  ['tip and pay settings', `${A}/settings/actions#updateTipPaySettings`, [{}]],
  ['inventory settings', `${A}/settings/actions#updateInventoryDefaults`, [{}]],
  ['Clover sales sync', `${A}/settings/actions#syncCloverSales`, [3]],
  ['Clover menu sync', `${A}/settings/actions#syncCloverInventory`, []],
  ['disconnect POS', `${A}/settings/actions#disconnectPOS`, []],
  ['2Touch config', `${A}/settings/actions#save2TouchConfig`, ['']],
  ['Toast sales sync', `${A}/settings/actions#syncToastSales`, [3]],
  ['Toast menu sync', `${A}/settings/actions#syncToastInventory`, []],
  ['save deal', `${A}/settings/bundle-actions#saveBundle`, [{}]],
  ['delete deal', `${A}/settings/bundle-actions#deleteBundle`, ['b']],
  ['exclude item', `${A}/settings/excluded-items-actions#excludeItem`, [{}]],
  ['remove exclusion', `${A}/settings/excluded-items-actions#removeExclusion`, ['x']],
  ['staff sign-up on', `${A}/settings/staff-access-actions#rotateStaffJoinCode`, []],
  ['staff sign-up off', `${A}/settings/staff-access-actions#disableStaffJoinCode`, []],
  ['add teammate', `${A}/settings/team-actions#addTeamMember`, [{}]],
  ['change role', `${A}/settings/team-actions#changeMemberRole`, [{}]],
  ['remove teammate', `${A}/settings/team-actions#removeTeamMember`, [{}]],
  ['enable push', `${A}/actions/notifications#subscribeToPush`, [{}]],
  ['disable push', `${A}/actions/notifications#unsubscribeFromPush`, ['e']],
  ['accept terms', '@/app/(app)/accept-terms/actions#acceptTerms', ['/app']],
  ['create a bar', '@/app/(app)/setup/actions#createOrgWithSettings', [{}]],
  ['resend confirmation', '@/app/(app)/setup/actions#resendConfirmation', []],
  ['pick POS', '@/app/(app)/setup/pos/actions#selectPOSProvider', ['toast']],
  ['connect Clover', '@/app/(app)/setup/pos/clover/actions#startCloverConnect', []],
  ['connect Toast', '@/app/(app)/setup/pos/toast/actions#connectToast', [{ client_id: 'a', client_secret: 'b', restaurant_guid: '00000000-0000' }]],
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

  it('unrefused passes real results through and throws the calm sentence for a refusal', () => {
    expect(unrefused('ok')).toBe('ok');
    expect(unrefused(undefined)).toBe(undefined);
    expect(() => unrefused({ ok: false, refused: true, error: DEMO_REFUSAL, message: DEMO_REFUSAL })).toThrow(DEMO_REFUSAL);
  });

  it('isRefused is false for ordinary results', () => {
    for (const r of [undefined, null, [], { ok: false, error: 'x' }, { ok: true }]) expect(isRefused(r)).toBe(false);
  });
});
