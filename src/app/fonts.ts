/**
 * Every weight declared by `@font-face` in `ui/styles.css` (UI-41). Boot loads all of them, so no
 * font file is fetched after the initial load when a screen first uses a weight (E2E-06). The
 * 700 face doubles as the board's bitmap number font (GAME_FONT).
 */
export const BUNDLED_FONTS = ['500 16px Fredoka', '600 16px Fredoka', '700 40px Fredoka'] as const;

interface FontLoader {
  fonts: { load(spec: string): Promise<unknown> };
}

/** Resolves once every bundled font is loaded, or after `timeoutMs` (a font never blocks boot). */
export function loadBundledFonts(doc: FontLoader | undefined, timeoutMs = 1500): Promise<void> {
  if (!doc || !('fonts' in doc)) return Promise.resolve();
  const all = Promise.all(BUNDLED_FONTS.map((spec) => doc.fonts.load(spec).catch(() => undefined)));
  return Promise.race([all, new Promise((r) => setTimeout(r, timeoutMs))]).then(() => undefined);
}
