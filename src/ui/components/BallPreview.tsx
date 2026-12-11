// A ball skin drawn in the DOM (Shop previews, Home's "My ball" orbits): CSS for the colour
// skins, the shared SVG art for art skins (Tech Spec §7.5).
import type { BallSkin } from '../../content/cosmetics';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** CSS for a ball skin preview, matching the Pixi drawing (Tech Spec §7.5). */
export function ballCss(b: BallSkin): string {
  const f = b.fill === null ? 'var(--ball)' : hex(b.fill);
  const s = hex(b.second);
  switch (b.pattern) {
    case 'solid':
      return f;
    case 'ring':
      return `radial-gradient(circle, ${s} 0 54%, ${f} 56%)`;
    case 'dot':
      return `radial-gradient(circle, ${s} 0 29%, ${f} 31%)`;
    case 'half':
      return `linear-gradient(${f} 50%, ${s} 50%)`;
    case 'halo':
      return `radial-gradient(circle, ${f} 0 71%, ${s} 73%)`;
    case 'art':
      return f;
  }
}

/** A ball skin preview: CSS for the colour skins, the shared SVG art for art skins. */
export function BallPreview({ skin, cls }: { skin: BallSkin; cls: string }) {
  if (skin.art) {
    const spin = skin.spin ?? 0;
    return (
      <span
        class={`${cls} prev-art${spin > 0 ? ' spin' : ''}`}
        style={spin > 0 ? { '--spin': `${(1 / spin).toFixed(2)}s` } : undefined}
      >
        <svg viewBox="-32 -32 64 64" dangerouslySetInnerHTML={{ __html: skin.art }} />
      </span>
    );
  }
  return <span class={cls} style={{ background: ballCss(skin) }} />;
}
