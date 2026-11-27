// A new server action is refused for the sample bar unless it is listed here as a read,
// and every screen that calls a refusing action has to look at what came back.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : []);
const sources = ['app', 'lib', 'components', 'hooks'].flatMap(walk).map((file) => ({ file, text: readFileSync(file, 'utf8') }));
const directive = (t: string, d: string) => new RegExp(`^(\\s|//[^\\n]*\\n|/\\*[\\s\\S]*?\\*/)*['"]${d}['"]`).test(t);

/** Reads, getting in and out, the public contact form, and a browser-only banner cookie. closeBar refuses by its own demo check. */
const NOT_REFUSED = new Set([
  'signOut', 'switchOrg', 'signInWithPassword', 'sendMagicLink', 'signUpOwner', 'resendSignup',
  'submitDemoRequest', 'dismissCashTipsBanner', 'closeBar', 'suggestDealItems',
]);
const READ = /^(get|list|load|compute)[A-Z0-9]/;

const actions = sources.filter((s) => directive(s.text, 'use server')).flatMap(({ file, text }) =>
  text.split(/^(?=export async function )/m).flatMap((part) => {
    const name = part.match(/^export async function (\w+)/)?.[1];
    return name ? [{ file, name, refuses: part.includes('demoRefusal()') }] : [];
  }));

describe('sample-bar refusal coverage', () => {
  it('every server action that is not a read refuses the sample visitor', () => {
    expect(actions.length).toBeGreaterThan(80);
    const open = actions.filter((a) => !a.refuses && !READ.test(a.name) && !NOT_REFUSED.has(a.name)).map((a) => `${a.file} ${a.name}`);
    expect(open).toEqual([]);
  });

  it('every screen that calls a refusing action checks for the refusal', () => {
    const names = actions.filter((a) => a.refuses).map((a) => a.name);
    const blind: string[] = [];
    for (const { file, text } of sources.filter((s) => directive(s.text, 'use client') || s.file.startsWith('hooks'))) {
      for (const name of names) {
        if (!new RegExp(`import\\s*(type\\s*)?\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from`).test(text)) continue;
        for (const m of text.matchAll(new RegExp(`(?<![\\w.])${name}\\(`, 'g'))) {
          const before = text.slice(Math.max(0, m.index - 40), m.index);
          const after = text.slice(m.index, m.index + 420);
          if (/(settle|run_\(\(\) =>)\(?\s*$/.test(before)) continue; // both helpers call isRefused
          if (/(unrefused|isRefused)\(\s*await\s+$/.test(before) || /isRefused\(|\br\.ok\b|\bres\.ok\b/.test(after)) continue;
          // `const x = await action(` followed anywhere later by a check of x.
          const held = before.match(/const (\w+) = await $/)?.[1];
          if (held && new RegExp(`isRefused\\(${held}\\)|\\b${held}\\.ok\\b`).test(text.slice(m.index))) continue;
          blind.push(`${file}:${text.slice(0, m.index).split('\n').length} ${name}`);
        }
      }
    }
    expect(blind).toEqual([]);
  });
});
