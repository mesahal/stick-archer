import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The app bundle must never contain the bot roster module: its seed lets anyone list every server bot
 * (docs/superpowers/specs/2026-12-20-bot-rekey-design.md). This walks the import graph from the app's entry point.
 */
const SRC = resolve(__dirname, '..');
const FORBIDDEN = ['economy/bots.ts', 'economy/botIds.ts', 'economy/botFriends.ts'].map((p) => resolve(SRC, p));

function resolveImport(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec);
  for (const c of [base, `${base}.ts`, `${base}/index.ts`]) if (existsSync(c) && c.endsWith('.ts')) return c;
  return null;
}

function reachable(entry: string): Map<string, string> {
  const seen = new Map<string, string>(); // file -> who imported it first
  const queue = [entry];
  seen.set(entry, '(entry)');
  while (queue.length) {
    const file = queue.pop()!;
    const text = readFileSync(file, 'utf8');
    // `import type` and `export type` are erased by the compiler: they do not put a module in the bundle.
    const re = /^\s*(?:import|export)\s+(?!type\b)[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/gm;
    for (const m of text.matchAll(re)) {
      const target = resolveImport(file, (m[1] ?? m[2] ?? m[3])!);
      if (target && !seen.has(target)) {
        seen.set(target, file);
        queue.push(target);
      }
    }
  }
  return seen;
}

describe('app bundle', () => {
  it('cannot reach the bot roster modules from main.ts', () => {
    const graph = reachable(resolve(SRC, 'main.ts'));
    for (const bad of FORBIDDEN) {
      expect(graph.has(bad), `${bad} is imported by ${graph.get(bad)}`).toBe(false);
    }
  });
});
