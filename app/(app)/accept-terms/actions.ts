'use server';

import { redirect } from 'next/navigation';
import { getCurrentOrg } from '@/lib/org';
import { recordTermsAcceptance } from '@/lib/terms';
import { safeNext } from '@/lib/auth/safe-next';
import { demoRefusal } from '@/lib/demo/write-guard';

/**
 * Records acceptance and returns the user to where they were headed.
 *
 * `next` is validated rather than trusted: it arrives as a query parameter, and
 * redirecting to an arbitrary value would turn the consent screen into an open
 * redirect — a phishing primitive on a page users are told to trust.
 */
export async function acceptTerms(next: string) {
  const no = await demoRefusal();
  if (no) return no;
  // Establishes the session and resolves the active bar for the record.
  const { org } = await getCurrentOrg();

  await recordTermsAcceptance(org.id);

  redirect(safeNext(next, '/app/dashboard'));
}
