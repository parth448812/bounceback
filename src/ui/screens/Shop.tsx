import { useState } from 'preact/hooks';
import {
  BALLS,
  CLASSIC_BALL,
  RAINBOW,
  TRAILS,
  type BallSkin,
  type TrailDef,
} from '../../content/cosmetics';
import { trailShapeSvg } from '../../content/art';
import { THEME_IDS, THEMES, type ThemeId } from '../../content/themes';
import { itemState, type ItemState } from '../../meta/economy';

export interface ShopProps {
  coins: number;
  owned: readonly string[];
  equipped: { ball: string; trail: string };
  theme: ThemeId;
  reducedMotion: boolean;
  onBuy: (id: string) => void;
  onEquip: (id: string) => void;
  onBack: () => void;
}

type Tab = 'balls' | 'trails' | 'themes';
const TABS: readonly [Tab, string][] = [
  ['balls', 'Balls'],
  ['trails', 'Trails'],
  ['themes', 'Themes'],
];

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
function BallPreview({ skin, cls }: { skin: BallSkin; cls: string }) {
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

function trailColor(t: TrailDef, k: number, ball: string): string {
  const c = t.color;
  if (c === 'accent') return 'var(--accent)';
  if (c === 'ball') return ball;
  if (c === 'rainbow') return hex(RAINBOW[k % RAINBOW.length] ?? 0xffffff);
  if (typeof c === 'number') return hex(c);
  return hex(c[k % c.length] ?? 0xffffff);
}

interface Item {
  id: string;
  name: string;
  preview: preact.JSX.Element;
}

function items(tab: Tab, ballSkin: BallSkin): Item[] {
  if (tab === 'balls')
    return BALLS.map((b) => ({
      id: b.id,
      name: b.name,
      preview: <BallPreview skin={b} cls="prev-ball" />,
    }));
  if (tab === 'trails') {
    const ballMain = ballSkin.fill === null ? 'var(--ball)' : hex(ballSkin.fill);
    return TRAILS.map((t) => {
      const shown = Math.min(t.length, 7);
      const st = { alpha: 0, scale: 0, rotation: 0, side: 0, color: 0 };
      return {
        id: t.id,
        name: t.name,
        preview: (
          <span class={`prev-trail${t.spin ? ' spin' : ''}`}>
            <BallPreview skin={ballSkin} cls="prev-head" />
            {Array.from({ length: shown }, (_, k) => {
              trailPreviewStyle(t, k + 1, st);
              return (
                <i
                  key={k}
                  style={{
                    opacity: Math.min(1, st.alpha + 0.2),
                    transform: `translateY(${(st.side * 0.5).toFixed(1)}px) rotate(${st.rotation.toFixed(2)}rad) scale(${st.scale.toFixed(2)})`,
                  }}
                >
                  <svg
                    viewBox="-32 -32 64 64"
                    dangerouslySetInnerHTML={{
                      __html: trailShapeSvg(t.shape ?? 'dot', trailColor(t, k, ballMain)),
                    }}
                  />
                </i>
              );
            })}
          </span>
        ),
      };
    });
  }
  return THEME_IDS.map((id) => {
    const t = THEMES[id];
    return {
      id: `theme.${id}`,
      name: t.name,
      preview: (
        <span class="prev-theme" style={{ background: t.css['--bg'] }}>
          {t.pixi.blockRamp.slice(1, 5).map((c, i) => (
            <i key={i} style={{ background: hex(c) }} />
          ))}
          <b style={{ background: t.css['--accent'] }} />
        </span>
      ),
    };
  });
}

/** Static preview styling of trail dot k, mirroring the renderer's trailStyle (Tech Spec §7.5). */
function trailPreviewStyle(
  t: TrailDef,
  k: number,
  out: { alpha: number; scale: number; rotation: number; side: number },
): void {
  const f = k / (t.length + 1);
  out.alpha = 0.55 * (1 - f);
  out.scale = (t.grow ? 0.45 + 0.8 * f : 1 - 0.55 * f) * (t.size ?? 1);
  out.rotation = t.spin ? k * 0.7 : 0;
  const drift = [0.6, -0.9, 0.3, 1, -0.5, -0.2, 0.8, -1, 0.1, -0.7][k % 10] ?? 0;
  out.side = t.zigzag ? (k % 2 === 1 ? t.zigzag : -t.zigzag) : (t.drift ?? 0) * drift;
}

function ItemButton(p: { name: string; state: ItemState; onBuy: () => void; onEquip: () => void }) {
  const st = p.state;
  if (st.kind === 'equipped')
    return (
      <button
        type="button"
        class="buy equipped"
        aria-pressed="true"
        aria-label={`${p.name} equipped`}
      >
        ✓ Equipped
      </button>
    );
  if (st.kind === 'owned')
    return (
      <button
        type="button"
        class="buy"
        aria-pressed="false"
        aria-label={`Equip ${p.name}`}
        onClick={p.onEquip}
      >
        Equip
      </button>
    );
  if (st.short > 0)
    return (
      <button
        type="button"
        class="buy short"
        disabled
        aria-label={`Buy ${p.name}, need ${st.short} more coins`}
      >
        Need {st.short} more
      </button>
    );
  return (
    <button
      type="button"
      class="buy primary"
      aria-label={`Buy ${p.name} for ${st.price} coins`}
      onClick={p.onBuy}
    >
      <i class="coin-dot" aria-hidden="true" />
      {st.price}
    </button>
  );
}

/** Shop (GDD §10.1, §13): cosmetics only. Cards in the Core-home style; motion off with Reduced motion. */
export function Shop(p: ShopProps) {
  const [tab, setTab] = useState<Tab>('balls');
  const wallet = { coins: p.coins, owned: p.owned, equipped: p.equipped, theme: p.theme };
  const skin = BALLS.find((b) => b.id === p.equipped.ball) ?? CLASSIC_BALL;
  const list = items(tab, skin);
  return (
    <main
      class={`screen shop${p.reducedMotion ? ' still' : ''}`}
      data-screen="SHOP"
      data-testid="shop"
    >
      <div class="map-sky" aria-hidden="true" />
      <header class="map-header shop-header">
        <button type="button" class="icon" aria-label="Back" onClick={p.onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.5" />
          </svg>
        </button>
        <h2>Shop</h2>
        <div class="shop-coins" data-testid="shop-coins" role="img" aria-label={`${p.coins} coins`}>
          <i class="coin-dot" aria-hidden="true" />
          {p.coins}
        </div>
      </header>
      <div class="shop-tabs" role="tablist" aria-label="Shop sections">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id ? 'true' : 'false'}
            aria-controls="shop-panel"
            class={tab === id ? 'on' : ''}
            onClick={() => {
              setTab(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div class="shop-scroll" id="shop-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        <ul class={`shop-grid ${tab}`} key={tab}>
          {list.map((it, i) => {
            const st = itemState(wallet, it.id);
            return (
              <li
                key={it.id}
                class={`shop-item ${st.kind}`}
                style={{ '--i': i, '--tone': `var(--ramp-${(i % 4) + 1})` }}
              >
                <span class="shop-preview" aria-hidden="true">
                  {it.preview}
                </span>
                <span class="shop-name">{it.name}</span>
                <ItemButton
                  name={it.name}
                  state={st}
                  onBuy={() => {
                    p.onBuy(it.id);
                  }}
                  onEquip={() => {
                    p.onEquip(it.id);
                  }}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </main>
  );
}
