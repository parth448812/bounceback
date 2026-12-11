import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEMES } from '../content/themes';
import { GAME_FONT } from './font';

const root = join(__dirname, '..');

describe('app font (GDD §11)', () => {
  it('UI-41 Fredoka is bundled and used by the UI, the Sans themes and the board', () => {
    const css = readFileSync(join(root, 'ui/styles.css'), 'utf8');
    for (const w of [500, 600, 700]) {
      const file = `fredoka-latin-${w}-normal.woff2`;
      expect(css).toMatch(
        new RegExp(
          `@font-face\\s*{[^}]*font-family:\\s*'Fredoka'[^}]*font-weight:\\s*${w}[^}]*${file}`,
        ),
      );
      expect(existsSync(join(root, 'ui/fonts', file))).toBe(true);
    }
    expect(existsSync(join(root, 'ui/fonts/OFL.txt'))).toBe(true);
    expect(css).toMatch(/body\s*{[^}]*font-family:\s*'Fredoka'/);
    expect(THEMES.midnight.css['--font-display']).toMatch(/^'Fredoka'/);
    expect(GAME_FONT).toMatch(/^Fredoka,/);
    // Credits (the creator card's back) names the font.
    const credits = readFileSync(join(root, 'ui/components/CreatorCard.tsx'), 'utf8');
    expect(credits).toContain('Fredoka');
  });
});
