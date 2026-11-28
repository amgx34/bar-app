/**
 * The sample bar is off unless BOTH are set. Off means the daily cron creates
 * nothing, /api/demo touches no database and no page offers the button. The
 * public pages are prerendered, so redeploy after changing either variable.
 */
export const demoEnabled = (env: Record<string, string | undefined> = process.env): boolean =>
  env.DEMO_ENABLED === 'true' && !!env.DEMO_USER_PASSWORD;
