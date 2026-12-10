import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BUNDLED_FONTS, loadBundledFonts } from './fonts';

describe('UI-41 bundled fonts load at boot', () => {
  it('UI-41 boot loads every bundled Fredoka weight, so no font is fetched after the initial load (E2E-06)', async () => {
    const css = readFileSync(join(import.meta.dirname, '..', 'ui', 'styles.css'), 'utf8');
    const weights = [...css.matchAll(/@font-face\s*\{[^}]*font-weight:\s*(\d+)/g)].map((m) => m[1]);
    expect(weights.length).toBeGreaterThan(0);
    for (const w of weights) expect(BUNDLED_FONTS.some((f) => f.startsWith(`${w} `))).toBe(true);

    const load = vi.fn(() => Promise.resolve([]));
    await loadBundledFonts({ fonts: { load } }, 50);
    expect(load.mock.calls.map((c: unknown[]) => c[0])).toEqual([...BUNDLED_FONTS]);
  });

  it('UI-41 a font that never loads does not block boot', async () => {
    const load = vi.fn(() => new Promise<never>(() => undefined));
    await expect(loadBundledFonts({ fonts: { load } }, 10)).resolves.toBeUndefined();
    await expect(loadBundledFonts(undefined, 10)).resolves.toBeUndefined();
  });
});
