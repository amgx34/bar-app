import { createClient } from '@supabase/supabase-js';
import { SEED_HEADERS } from '@/lib/demo/constants';
import { guardClient } from '@/lib/demo/write-guard';

const serviceClient = (options?: Parameters<typeof createClient>[2]) =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    options,
  );

/** Unguarded and seed-marked: only for the demo seed and refresh, which must write to the sample bars. */
export const createSeedAdminClient = () => serviceClient({ global: { headers: SEED_HEADERS } });

// Writes made for the shared sample-bar visitor are refused here (lib/demo/write-guard.ts).
export const createAdminClient = () => guardClient(serviceClient());
