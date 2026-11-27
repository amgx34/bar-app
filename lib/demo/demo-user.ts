// Finding and repairing the shared sample visitor. Relative .ts imports: the seed command loads this too.
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { DEMO_APP_METADATA } from './constants.ts';
import { UNIVERSAL_EMAIL } from './universal.ts';

/**
 * By the admin-only app_metadata marker first, which a visitor cannot edit, so a
 * changed address is still found. The address is the fallback for a user seeded
 * before the marker existed.
 */
export async function findDemoUser(db: SupabaseClient): Promise<User | null> {
  let byEmail: User | null = null;
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Could not list users: ${error.message}`);
    const marked = data.users.find((u) => u.app_metadata?.rail_shared_demo === true);
    if (marked) return marked;
    byEmail ??= data.users.find((u) => u.email?.toLowerCase() === UNIVERSAL_EMAIL) ?? null;
    if (data.users.length < 200) return byEmail;
  }
}

/** Puts the address and password back after a visitor changed them through the Auth API. */
export async function resetDemoUser(db: SupabaseClient, password: string): Promise<boolean> {
  const user = await findDemoUser(db);
  if (!user) return false;
  const { error } = await db.auth.admin.updateUserById(user.id, {
    email: UNIVERSAL_EMAIL, email_confirm: true, password, app_metadata: DEMO_APP_METADATA,
  });
  if (error) console.error('[demo] could not reset the shared visitor:', error.message);
  return !error;
}
