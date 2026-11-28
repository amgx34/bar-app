// Renders the public pages that carried the demo button, with the sample bar off and on.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/navigation', () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams(), usePathname: () => '/' }));
vi.mock('@/app/(auth)/login/login-form', () => ({ LoginForm: () => null }));
vi.mock('../../(auth)/login/login-form', () => ({ LoginForm: () => null }));

const PAGES: [string, () => Promise<{ default: unknown }>][] = [
  ['landing', () => import('../../page')],
  ['login', () => import('../../(auth)/login/page')],
  ['thank-you', () => import('../../thank-you/page')],
];
const html = async (load: () => Promise<{ default: unknown }>) =>
  renderToStaticMarkup(createElement((await load()).default as ComponentType));

afterEach(() => vi.unstubAllEnvs());

describe.each(PAGES)('%s page', (name, load) => {
  it('offers a demo request, never a demo button that would fail, when the sample bar is off', async () => {
    vi.stubEnv('DEMO_ENABLED', '');
    const out = await html(load);
    expect(out).not.toMatch(/try the demo|demo bar|demo uses|starting a demo/i);
    if (name !== 'thank-you') expect(out).toMatch(/href="\/?#contact"/);
  });

  it('shows the button when the owner turned it on', async () => {
    vi.stubEnv('DEMO_ENABLED', 'true');
    vi.stubEnv('DEMO_USER_PASSWORD', 'a-long-random-demo-password-0123456789');
    expect(await html(load)).toContain('Try the demo');
  });
});
