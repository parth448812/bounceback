// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CSS_TOKENS, THEMES } from '../content/themes';
import { applyTheme } from './theme';

describe('DOM theming (Tech Spec §7.5)', () => {
  it('THM-03 applyTheme sets every CSS token and data-theme, and switching replaces them', () => {
    const root = document.createElement('div');
    applyTheme(root, 'midnight');
    expect(root.dataset['theme']).toBe('midnight');
    for (const k of CSS_TOKENS) expect(root.style.getPropertyValue(k)).toBe(THEMES.midnight.css[k]);
    applyTheme(root, 'sand');
    expect(root.dataset['theme']).toBe('sand');
    for (const k of CSS_TOKENS) expect(root.style.getPropertyValue(k)).toBe(THEMES.sand.css[k]);
  });
});
