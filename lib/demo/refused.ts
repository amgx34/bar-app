/**
 * A sample-bar refusal as a RETURN value: a thrown server-action error is masked
 * in a production build. Servers make one with demoRefusal() (write-guard.ts).
 * No imports here, so client components can use the check.
 */
export type Refused = { ok: false; refused: true; error: string; message: string };

export const isRefused = (r: unknown): r is Refused =>
  typeof r === 'object' && r !== null && (r as Refused).refused === true;
