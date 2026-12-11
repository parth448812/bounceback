import { useEffect, useRef, useState } from 'preact/hooks';
import {
  BALLS,
  CLASSIC_BALL,
  RAINBOW,
  SUPPORTER_BALL,
  TRAILS,
  type BallSkin,
  type TrailDef,
} from '../../content/cosmetics';
import { trailShapeSvg } from '../../content/art';
import {
  BUILTIN_THEMES,
  SHOP_THEMES,
  SUPPORTER_THEMES,
  THEMES,
  type ThemeId,
} from '../../content/themes';
import { itemState, type ItemState } from '../../meta/economy';
import { PACK_DEFS, PACK_VIEWBOX, packArt, type PackKind } from '../packArt';

export interface ShopProps {
  coins: number;
  owned: readonly string[];
  equipped: { ball: string; trail: string };
  theme: ThemeId;
  reducedMotion: boolean;
  onBuy: (id: string) => void;
  onEquip: (id: string) => void;
  onBack: () => void;
  /** Shop › Coins (RULE-META-07..09); without it the tab says the store is unavailable. */
  store?: CoinStore | undefined;
  onBuyProduct?: ((id: string) => void) | undefined;
  onRestore?: (() => void) | undefined;
  onRedeem?: (() => void) | undefined;
}

export interface CoinStore {
  available: boolean;
  supporter: boolean;
  products: readonly { id: string; price: string }[];
}

type Tab = 'balls' | 'trails' | 'themes' | 'coins';
const TABS: readonly [Tab, string][] = [
  ['balls', 'Balls'],
  ['trails', 'Trails'],
  ['themes', 'Themes'],
  ['coins', 'Coins'],
];

/** The four coin packs (GDD §13): display name, coins, the art (`ui/packArt.ts`). */
const PACKS: readonly (readonly [string, string, number, PackKind])[] = [
  ['coins.500', 'Pouch of Coins', 500, 'pouch'],
  ['coins.1500', 'Bag of Coins', 1500, 'bag'],
  ['coins.3500', 'Chest of Coins', 3500, 'chest'],
  ['coins.8000', 'Vault of Coins', 8000, 'vault'],
];
const fmt = (n: number) => n.toLocaleString('en-US');

/** Shop › Coins: packs, the Supporter card, Restore and Redeem code (UI-61). */
function CoinsPanel(p: {
  store: CoinStore;
  /** Opened from a locked Supporter item (UI-62): bring the Supporter card into view and glow. */
  spotlight: boolean;
  reducedMotion: boolean;
  onBuyProduct: (id: string) => void;
  onRestore: () => void;
  onRedeem: () => void;
}) {
  const supRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!p.spotlight) return;
    supRef.current?.scrollIntoView({
      behavior: p.reducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [p.spotlight, p.reducedMotion]);
  const price = (id: string) => p.store.products.find((x) => x.id === id)?.price ?? null;
  if (!p.store.available)
    return (
      <div class="coins-panel">
        <section class="store-off" role="status">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9l8-5 8 5v2H4zM6 12v6M10 12v6M14 12v6M18 12v6M3 20h18" />
          </svg>
          <h3>Store unavailable</h3>
          <p>Purchases can't be made right now. Try again later.</p>
        </section>
      </div>
    );
  const supPrice = price('supporter');
  return (
    <div class="coins-panel">
      <ul class="pack-grid">
        {PACKS.map(([id, name, coins, kind], i) => {
          const pr = price(id);
          return (
            <li key={id} class="coin-pack" data-testid="coin-pack" style={{ '--i': i }}>
              {i === PACKS.length - 1 && <span class="pack-tag">Best value</span>}
              <svg
                class={`pack-art ${kind}`}
                viewBox={PACK_VIEWBOX}
                aria-hidden="true"
                dangerouslySetInnerHTML={{ __html: `<defs>${PACK_DEFS}</defs>${packArt(kind)}` }}
              />
              <span class="pack-name">{name}</span>
              <span class="pack-coins">{fmt(coins)}</span>
              {pr !== null && (
                <button
                  type="button"
                  class="buy primary"
                  aria-label={`Buy ${name}, ${fmt(coins)} coins, for ${pr}`}
                  onClick={() => {
                    p.onBuyProduct(id);
                  }}
                >
                  {pr}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <section
        ref={supRef}
        class={`supporter-card${p.store.supporter ? ' owned' : ''}${p.spotlight ? ' spotlight' : ''}`}
        data-testid="supporter-card"
      >
        <span class="sup-heart" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d={HEART} />
          </svg>
        </span>
        <h3>Supporter Pack</h3>
        {p.store.supporter ? (
          <p class="sup-thanks">
            <b>Thank you!</b> You're backing a one-person studio. Your Supporter ball and theme are
            in the Shop.
          </p>
        ) : (
          <>
            <ul class="sup-perks">
              <li>
                <i class="coin-dot" aria-hidden="true" />
                1,000 coins
              </li>
              <li>The Supporter ball and Supporter theme</li>
              <li>A Supporter bonus of +25 coins instead of ads</li>
            </ul>
            {supPrice !== null && (
              <button
                type="button"
                class="primary sup-buy"
                aria-label={`Buy Supporter Pack for ${supPrice}`}
                onClick={() => {
                  p.onBuyProduct('supporter');
                }}
              >
                Support · {supPrice}
              </button>
            )}
          </>
        )}
      </section>
      <div class="coins-links">
        <button type="button" class="link" onClick={p.onRestore}>
          Restore purchases
        </button>
        <button type="button" class="redeem" onClick={p.onRedeem}>
          Redeem code
        </button>
      </div>
      <p class="coins-note">Bought coins live on this device. Use Export save to keep them.</p>
    </div>
  );
}

const noop = () => undefined;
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
  /** A Supporter item (RULE-META-08): holo card and badge (UI-62). */
  supporter?: boolean;
}

/** The Supporter heart (the Coins tab's Supporter card uses the same path). */
const HEART =
  'M12 20.5C6 16.6 2.5 13.2 2.5 9.2 2.5 6.4 4.6 4.5 7.1 4.5c2 0 3.6 1.2 4.9 3 1.3-1.8 2.9-3 4.9-3 2.5 0 4.6 1.9 4.6 4.7 0 4-3.5 7.4-9.5 11.3z';

function themeItem(id: ThemeId): Item {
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
}

function items(tab: Exclude<Tab, 'coins'>, ballSkin: BallSkin): Item[] {
  if (tab === 'balls')
    // Classic, then the Supporter ball, then the coin skins.
    return [
      CLASSIC_BALL,
      SUPPORTER_BALL,
      ...BALLS.filter((b) => b !== CLASSIC_BALL && !b.supporter),
    ].map((b) => ({
      id: b.id,
      name: b.name,
      preview: <BallPreview skin={b} cls="prev-ball" />,
      supporter: b.supporter === true,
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
  // The free built-ins, then the Supporter theme, then the shop themes.
  return [
    ...BUILTIN_THEMES.map(themeItem),
    ...SUPPORTER_THEMES.map((id) => ({ ...themeItem(id), supporter: true })),
    ...SHOP_THEMES.map(themeItem),
  ];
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

function ItemButton(p: {
  name: string;
  state: ItemState;
  onBuy: () => void;
  onEquip: () => void;
  onUnlock: () => void;
}) {
  const st = p.state;
  if (st.kind === 'supporter')
    return (
      <button
        type="button"
        class="buy sup-unlock"
        aria-label={`Unlock ${p.name} with the Supporter Pack`}
        onClick={p.onUnlock}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={HEART} />
        </svg>
        Unlock
      </button>
    );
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
  const [spotlight, setSpotlight] = useState(false);
  const wallet = {
    coins: p.coins,
    owned: p.owned,
    equipped: p.equipped,
    theme: p.theme,
    supporter: p.store?.supporter ?? false,
  };
  const skin = BALLS.find((b) => b.id === p.equipped.ball) ?? CLASSIC_BALL;
  const list = tab === 'coins' ? [] : items(tab, skin);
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
              setSpotlight(false);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div class="shop-scroll" id="shop-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'coins' ? (
          <CoinsPanel
            store={p.store ?? { available: false, supporter: false, products: [] }}
            spotlight={spotlight}
            reducedMotion={p.reducedMotion}
            onBuyProduct={p.onBuyProduct ?? noop}
            onRestore={p.onRestore ?? noop}
            onRedeem={p.onRedeem ?? noop}
          />
        ) : (
          <ul class={`shop-grid ${tab}`} key={tab}>
            {list.map((it, i) => {
              const st = itemState(wallet, it.id);
              return (
                <li
                  key={it.id}
                  class={`shop-item ${st.kind}${it.supporter ? ' sup-item' : ''}${st.kind === 'supporter' ? ' locked' : ''}`}
                  data-testid={it.supporter ? 'supporter-item' : undefined}
                  style={{ '--i': i, '--tone': `var(--ramp-${(i % 4) + 1})` }}
                >
                  {it.supporter && (
                    <span class="sup-badge">
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d={HEART} />
                      </svg>
                      Supporter
                    </span>
                  )}
                  <span class="shop-preview" aria-hidden="true">
                    {it.preview}
                    {st.kind === 'supporter' && (
                      <i class="sup-lock">
                        <svg viewBox="0 0 24 24">
                          <path d="M7 10V8a5 5 0 0 1 10 0v2h.5A1.5 1.5 0 0 1 19 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-8A1.5 1.5 0 0 1 6.5 10zm2.5 0h5V8a2.5 2.5 0 0 0-5 0z" />
                        </svg>
                      </i>
                    )}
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
                    onUnlock={() => {
                      setTab('coins');
                      setSpotlight(true);
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
