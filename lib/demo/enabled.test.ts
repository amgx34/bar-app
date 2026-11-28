import { describe, it, expect } from 'vitest';
import { demoEnabled } from './enabled';

describe('the sample bar is off unless the owner turns it on', () => {
  const password = 'a-long-random-demo-password-0123456789';
  it('is off with nothing set, or with only one of the two settings', () => {
    expect(demoEnabled({})).toBe(false);
    expect(demoEnabled({ DEMO_USER_PASSWORD: password })).toBe(false);
    expect(demoEnabled({ DEMO_ENABLED: 'true' })).toBe(false);
    expect(demoEnabled({ DEMO_ENABLED: 'true', DEMO_USER_PASSWORD: '' })).toBe(false);
  });
  it('accepts only the exact word true', () => {
    for (const v of ['1', 'yes', 'TRUE', 'false']) expect(demoEnabled({ DEMO_ENABLED: v, DEMO_USER_PASSWORD: password })).toBe(false);
    expect(demoEnabled({ DEMO_ENABLED: 'true', DEMO_USER_PASSWORD: password })).toBe(true);
  });
});
