import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const head = vi.hoisted(() => ({ demo: '1' }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'x-rail-demo': head.demo }) }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(), clientIp: () => 'ip', RATE_LIMITS: {} }));

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(join(dir, e.name))) : /\.(ts|tsx|mjs)$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []);
const sources = ['app', 'lib', 'components', 'scripts', 'proxy.ts'].flatMap((d) => (d.endsWith('.ts') ? [d] : walk(d)))
  .map((file) => ({ file, text: readFileSync(file, 'utf8') }));
const PARSER = /\bparse(?:Inventory|Shipment|ZReport|Shifts)WithAI\s*\(/g;

describe('the one door to the AI provider', () => {
  it('callModel refuses the sample visitor before the provider is called', async () => {
    const { callModel } = await import('@/lib/ai-parsers/guardrails');
    const provider = vi.fn(async () => 'x');
    await expect(callModel(provider)).rejects.toThrow('This is the sample bar.');
    expect(provider).not.toHaveBeenCalled();
    head.demo = '0';
    await expect(callModel(provider)).resolves.toBe('x');
  });

  it('every provider request anywhere goes through callModel', () => {
    for (const { file, text } of sources) {
      expect(text, `${file} calls the provider directly`).not.toMatch(/api\.groq\.com/);
      const calls = text.match(/\.completions\s*\.create\s*\(/g)?.length ?? 0;
      const wrapped = text.match(/callModel\(\s*\(\)\s*=>\s*\w+\.chat\.completions\.create\(/g)?.length ?? 0;
      expect(wrapped, `${file} has a provider call outside callModel`).toBe(calls);
      if (/from 'groq-sdk'/.test(text)) expect(calls, `${file} imports Groq in a shape this test cannot check`).toBeGreaterThan(0);
    }
  });

  it('every caller of a parser returns the refusal, or on the client shows it', () => {
    let seen = 0;
    for (const { file, text } of sources) {
      const client = /^'use client'/.test(text);
      for (const m of text.matchAll(PARSER)) {
        const before = text.slice(0, m.index);
        if (/function\s+$/.test(before)) continue; // the definition itself
        seen++;
        if (client) { expect(text, `${file} must show the refusal`).toContain('isRefused('); continue; }
        const body = before.slice(before.lastIndexOf('export async function'));
        expect(body, `${file} calls a parser without demoRefusal() first`).toContain('demoRefusal()');
      }
    }
    expect(seen).toBeGreaterThanOrEqual(4);
  });

  it('parsers the browser can call directly refuse before anything else', () => {
    for (const { file, text } of sources.filter((s) => s.file.startsWith('lib/ai-parsers/') && /^'use server'/.test(s.text))) {
      const body = text.slice(text.indexOf('export async function'));
      const at = body.indexOf('demoRefusal()');
      expect(at, file).toBeGreaterThan(-1);
      expect(at, file).toBeLessThan(body.indexOf('enforceAiQuota()'));
    }
  });
});
