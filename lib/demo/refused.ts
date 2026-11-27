/**
 * A sample-bar refusal as a RETURN value: a thrown server-action error is masked
 * in a production build. Servers make one with demoRefusal() (write-guard.ts).
 * No imports here, so client components can use the check.
 */
export type Refused = { ok: false; refused: true; error: string; message: string };

export const isRefused = (r: unknown): r is Refused =>
  typeof r === 'object' && r !== null && (r as Refused).refused === true;

/** For screens with a try/catch: a refusal becomes a thrown sentence, raised in the browser so production does not mask it. */
export function unrefused<T>(result: T): Exclude<T, Refused> {
  if (isRefused(result)) throw new Error(result.message);
  return result as Exclude<T, Refused>;
}
