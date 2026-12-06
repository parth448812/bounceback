// Applies a theme's CSS tokens as custom properties (Tech Spec §7.5).
import { CSS_TOKENS, THEMES, type ThemeId } from '../content/themes';

export function applyTheme(root: HTMLElement, id: ThemeId): void {
  const t = THEMES[id];
  for (const k of CSS_TOKENS) root.style.setProperty(k, t.css[k]);
  root.style.setProperty('color-scheme', t.scheme);
  root.dataset['theme'] = id;
}
