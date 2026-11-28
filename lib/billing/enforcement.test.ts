import { describe, it, expect, vi, afterEach } from 'vitest';
import { enforcementOn } from './stripe';

afterEach(() => vi.unstubAllEnvs());

describe('the paywall can never be on without Stripe', () => {
  it('is off with BILLING_ENFORCE alone: nobody could pay to get back in', () => {
    vi.stubEnv('BILLING_ENFORCE', 'true');
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    expect(enforcementOn()).toBe(false);
  });
  it('needs both', () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x');
    vi.stubEnv('BILLING_ENFORCE', '');
    expect(enforcementOn()).toBe(false);
    vi.stubEnv('BILLING_ENFORCE', 'true');
    expect(enforcementOn()).toBe(true);
  });
});
