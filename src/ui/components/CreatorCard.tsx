import { useEffect, useState } from 'preact/hooks';
import { BALLS, CLASSIC_BALL, NO_TRAIL, TRAILS } from '../../content/cosmetics';
import { LEVEL_COUNT } from '../../content/levels';
import { MENU_MUSIC } from '../../content/menuMusic';
import { THEME_IDS } from '../../content/themes';

/** How long the stat tiles take to count up when the page opens (ms). */
export const COUNT_UP_MS = 900;

/** The roles on the card's back, each credited to Parth. */
export const CREATOR_ROLES = [
  'Game design',
  'Code and physics',
  'Levels',
  'Art, balls and trails',
  'Sound and music',
  'Testing',
] as const;

export interface CreatorStat {
  label: string;
  total: number;
}

/** The front's six stat tiles, counted from the content catalogs so they stay true. */
export function creatorStats(): CreatorStat[] {
  return [
    { label: 'Levels', total: LEVEL_COUNT },
    { label: 'Balls', total: BALLS.filter((b) => b !== CLASSIC_BALL).length },
    { label: 'Trails', total: TRAILS.filter((t) => t !== NO_TRAIL).length },
    { label: 'Themes', total: THEME_IDS.length },
    { label: 'Songs', total: MENU_MUSIC.length },
    { label: 'Developer', total: 1 },
  ];
}

/** The value a tile shows `ms` after the page opened: ease-out from 0 to `total`, whole numbers. */
export function countUp(total: number, ms: number): number {
  const k = Math.min(1, Math.max(0, ms / COUNT_UP_MS));
  return Math.min(total, Math.round(total * (1 - (1 - k) ** 3)));
}

/** Count-up clock: ms since mount, ticking until COUNT_UP_MS (then idle: no frames on menus). */
function useCountClock(still: boolean): number {
  const [ms, setMs] = useState(
    still || typeof requestAnimationFrame !== 'function' ? COUNT_UP_MS : 0,
  );
  useEffect(() => {
    if (ms >= COUNT_UP_MS) return;
    let raf = 0;
    let start = -1;
    const step = (now: number): void => {
      if (start < 0) start = now;
      const t = now - start;
      setMs(t);
      if (t < COUNT_UP_MS) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
    };
    // Runs once per mount: the clock only moves forward.
  }, []);
  return ms;
}

/** A small Core mark: glow, ring, disc and highlight. */
function CoreMark(p: { class: string }) {
  return (
    <svg class={p.class} viewBox="0 0 100 100" aria-hidden="true">
      <circle class="cm-glow" cx="50" cy="50" r="31" />
      <circle class="cm-ring" cx="50" cy="50" r="22" />
      <circle class="cm-core" cx="50" cy="50" r="16" />
      <circle class="cm-hi" cx="50" cy="50" r="7" />
    </svg>
  );
}

/** Tilted blocks in the art window: [left %, top %, ramp step, angle]. */
const ART_BLOCKS: readonly (readonly [number, number, number, number])[] = [
  [6, 64, 1, -12],
  [20, 76, 2, 8],
  [72, 72, 3, -6],
  [86, 54, 4, 14],
  [82, 10, 2, -10],
  [8, 12, 3, 6],
];

/**
 * Settings › Credits (GDD §10.1, UI-58/59): a holographic "1 of 1" collectible card of the maker.
 * Tap flips it; dragging tilts it (input/devices/tilt.ts writes --tilt-x/--tilt-y on [data-tilt]).
 */
export function CreatorCard(p: { reducedMotion: boolean }) {
  const [flipped, setFlipped] = useState(false);
  const ms = useCountClock(p.reducedMotion);
  const stats = creatorStats();
  return (
    <div class={`cc-scene${p.reducedMotion ? ' still' : ''}`}>
      <button
        type="button"
        class={`creator-card${p.reducedMotion ? ' still' : ''}`}
        data-tilt=""
        data-flipped={flipped ? '' : undefined}
        aria-pressed={flipped}
        aria-label="Creator card, Parth Patel. Flip for credits"
        onClick={() => {
          setFlipped((f) => !f);
        }}
      >
        <span class="cc-sway">
          <span class="cc-turn">
            <span class="cc-face cc-front">
              <span class="cc-inner">
                <span class="cc-top">
                  <span class="cc-rarity">
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 2.5l2.9 6 6.6.8-4.9 4.5 1.3 6.6L12 17.1l-5.9 3.3 1.3-6.6-4.9-4.5 6.6-.8z" />
                    </svg>
                    Legendary
                  </span>
                  <span class="cc-serial">1 / 1</span>
                </span>
                <span class="cc-art" aria-hidden="true">
                  {ART_BLOCKS.map(([x, y, r, a]) => (
                    <i
                      key={`${x}-${y}`}
                      class="cc-block"
                      style={`left:${x}%;top:${y}%;--r:${a}deg;background:var(--ramp-${r});`}
                    />
                  ))}
                  <span class="cc-orbit">
                    <CoreMark class="cc-core" />
                    <i class="cc-ball b1" />
                    <i class="cc-ball b2" />
                    <i class="cc-ball b3" />
                  </span>
                </span>
                <span class="cc-name">PARTH PATEL</span>
                <span class="cc-class">Creator · One-person studio</span>
                <span class="cc-stats">
                  {stats.map((s) => {
                    const v = countUp(s.total, ms);
                    return (
                      <span
                        class="cc-stat"
                        key={s.label}
                        role="img"
                        aria-label={`${s.total} ${s.label}`}
                      >
                        <span class="cc-num">{v}</span>
                        <span class="cc-bar">
                          <i style={`width:${s.total ? (v / s.total) * 100 : 100}%`} />
                        </span>
                        <span class="cc-label">{s.label}</span>
                      </span>
                    );
                  })}
                </span>
                <span class="cc-ability">
                  <b>Solo Run.</b> Designs, codes, tests and scores every level. Never splits the
                  credit.
                </span>
                <span class="cc-foil" aria-hidden="true" />
              </span>
            </span>
            <span class="cc-face cc-back">
              <span class="cc-inner">
                <CoreMark class="cc-back-core" />
                <span class="cc-title">Bounceback Core</span>
                <span class="cc-cardno">Card #001 of 001</span>
                <span class="cc-roles">
                  {CREATOR_ROLES.map((r) => (
                    <span class="cc-role" key={r}>
                      <span>{r}</span>
                      <b>Parth</b>
                    </span>
                  ))}
                </span>
                <span class="cc-tools">
                  Built with PixiJS, Preact, Capacitor and fflate (all MIT). Set in Fredoka by the
                  Fredoka Project Authors (SIL Open Font License). Thanks to everyone who
                  playtested.
                </span>
                <span class="cc-foil" aria-hidden="true" />
              </span>
            </span>
          </span>
        </span>
      </button>
      <p class="cc-hint" aria-hidden="true">
        {p.reducedMotion ? 'Tap to flip' : 'Drag to tilt · Tap to flip'}
      </p>
    </div>
  );
}
