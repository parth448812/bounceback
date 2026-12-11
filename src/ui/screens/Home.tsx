import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Difficulty } from '../../core/index';
import { trailShapeSvg } from '../../content/art';
import {
  BALLS,
  CLASSIC_BALL,
  NO_TRAIL,
  TRAILS,
  type BallSkin,
  type TrailDef,
} from '../../content/cosmetics';
import { BallPreview } from '../components/BallPreview';
import {
  KICK_MS,
  NUDGE_MS,
  TAP_NUDGE,
  kickOrbit,
  kickTurns,
  lookChanged,
  pinBeat,
  popBall,
  trailDots,
} from '../orbitMotion';
import { firstVisit, phaseVar, pinLoops } from '../transition';

export interface HomeProps {
  hasActiveRun: boolean;
  best: number;
  runs: number;
  coins: number;
  reducedMotion: boolean;
  onResume: () => void;
  onEndless: () => void;
  onSettings: () => void;
  onLevels: () => void;
  onShop: () => void;
  /** Newest unlocked level and the star total, for the Levels tile (UI-27). */
  nextLevel: number;
  stars: number;
  maxStars: number;
  /** Endless difficulty (RULE-END-05); `best` is this difficulty's best. */
  difficulty: Difficulty;
  onDifficulty: (d: Difficulty) => void;
  /** Game Center (GC-05): the trophy button shows only while a player is signed in. */
  gameCenter?: { available: boolean; alias: string | null } | undefined;
  onGameCenter?: ((view: 'leaderboards' | 'achievements') => void) | undefined;
  /** Settings › Home orbits (GDD §10.1, SAV-28): plain balls, or the equipped ball and trail. */
  orbitLook?: 'classic' | 'ball' | undefined;
  equipped?: { ball: string; trail: string } | undefined;
  /** The playing music's beat grid (MUS-09); the rings and Core follow it. */
  beat?: (() => { bpm: number; origin: number } | null) | undefined;
  /** A flick or a tap on the orbits (the app plays a light haptic). */
  onOrbitTouch?: (() => void) | undefined;
}

/** Ball sizes (px) per orbit in the "My ball" look: the leading ball is biggest (UI-65). */
const BALL_PX: readonly (readonly number[])[] = [[22, 14], [16, 12], [11]];
/** Where each ball sits on its orbit: the first at the top, the second at the bottom (deg). */
const BALL_DEG = [0, 180] as const;

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

type Beat = { bpm: number; origin: number };
const sameBeat = (a: Beat | null, b: Beat | null): boolean =>
  a === b || (!!a && !!b && a.bpm === b.bpm && Math.abs(a.origin - b.origin) < 2);

/** One orbit: its kick layer holds the balls (and, in the ball look, their trail dots). */
function OrbitRing(props: {
  index: number;
  look: 'classic' | 'ball';
  skin: BallSkin;
  trail: TrailDef;
}) {
  const { index: i, look, skin, trail } = props;
  const sizes = BALL_PX[i] ?? [];
  const color = skin.fill === null ? 'var(--ball)' : hex(skin.fill);
  return (
    <div class={`orbit o${i + 1}`}>
      <div class="orbit-kick">
        {sizes.map((px, j) => (
          <b
            key={j}
            data-orbit-ball={`${i}-${j}`}
            style={
              look === 'ball' ? { width: `${px}px`, height: `${px}px`, '--skin': color } : undefined
            }
          >
            {look === 'ball' && <BallPreview skin={skin} cls="orbit-skin" />}
          </b>
        ))}
        {look === 'ball' &&
          sizes.flatMap((px, j) =>
            trailDots(trail, px, i, color).map((d, k) => (
              <i
                key={`t${j}-${k}`}
                class="tdot"
                style={{
                  rotate: `${((BALL_DEG[j] ?? 0) + d.angle).toFixed(2)}deg`,
                  opacity: d.opacity.toFixed(2),
                  '--ts': `${(px * d.scale).toFixed(1)}px`,
                }}
                dangerouslySetInnerHTML={{
                  __html: `<svg viewBox="-32 -32 64 64">${trailShapeSvg(d.shape, d.color)}</svg>`,
                }}
              />
            )),
          )}
      </div>
    </div>
  );
}

const DIFFICULTIES: readonly [Difficulty, string][] = [
  ['easy', 'Easy'],
  ['medium', 'Medium'],
  ['hard', 'Hard'],
];

/** Decorative blocks floating around the Core: [left %, top %, ramp step 1–4, HP, tilt°]. */
export const FLOATERS: readonly (readonly [number, number, 1 | 2 | 3 | 4, number, number])[] = [
  [4, 10, 3, 9, -6],
  [78, 4, 1, 3, 5],
  [86, 22, 4, 15, -4],
  [2, 74, 2, 6, 4],
  [84, 78, 3, 12, -5],
  [16, 90, 1, 2, 7],
];

interface Floater {
  hp: number;
  /** Bumped on every tap so the punch animation restarts. */
  hits: number;
  popped: number;
}

/** Home (GDD §10.1): the Core hero. Tapping the Core starts Endless. */
export function Home(p: HomeProps) {
  const [floaters, setFloaters] = useState<Floater[]>(() =>
    FLOATERS.map(([, , , hp]) => ({ hp, hits: 0, popped: 0 })),
  );
  // Set once per mount: the intro plays on the first visit only, loops keep their phase (UI-19).
  const [motion] = useState(() => {
    const at = performance.now();
    return {
      intro: firstVisit('HOME'),
      phase: phaseVar(at),
      at,
    };
  });
  // Loops start at the mount time their --phase was taken, not frames later (UI-63).
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (ref.current) pinLoops(ref.current, motion.at);
  }, [motion]);
  // Orbits play along (GDD §10.1, UI-64, UI-65).
  const look = p.orbitLook ?? 'classic';
  const skin = BALLS.find((b) => b.id === p.equipped?.ball) ?? CLASSIC_BALL;
  const trail = TRAILS.find((t) => t.id === p.equipped?.trail) ?? NO_TRAIL;
  const stage = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState<Beat | null>(() =>
    p.reducedMotion ? null : (p.beat?.() ?? null),
  );
  useEffect(() => {
    if (p.reducedMotion || !p.beat) {
      setBeat(null);
      return;
    }
    const read = p.beat;
    const check = () => {
      const b = read();
      setBeat((cur) => (sameBeat(cur, b) ? cur : b));
    };
    check();
    const timer = setInterval(check, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [p.beat, p.reducedMotion]);
  useLayoutEffect(() => {
    if (beat && ref.current) pinBeat(ref.current, beat.origin);
  }, [beat]);
  // Flicks and taps arrive from input/devices/orbitTouch.ts as events on the stage.
  const touch = useRef(p.onOrbitTouch);
  touch.current = p.onOrbitTouch;
  useEffect(() => {
    const el = stage.current;
    if (!el || p.reducedMotion) return;
    const kickEl = (o: number) => el.querySelector<HTMLElement>(`.orbit.o${o + 1} > .orbit-kick`);
    const onFlick = (e: Event) => {
      const d = (e as CustomEvent<{ orbit: number; speed: number }>).detail;
      const k = kickEl(d.orbit);
      const turns = kickTurns(d.speed, d.orbit);
      if (!k || turns === 0) return;
      kickOrbit(k, turns, KICK_MS);
      touch.current?.();
    };
    const onTap = (e: Event) => {
      const d = (e as CustomEvent<{ orbit: number; ball: number }>).detail;
      const k = kickEl(d.orbit);
      const b = el.querySelector<HTMLElement>(`[data-orbit-ball="${d.orbit}-${d.ball}"]`);
      if (!k || !b) return;
      kickOrbit(k, TAP_NUDGE, NUDGE_MS);
      popBall(b);
      touch.current?.();
    };
    el.addEventListener('orbitflick', onFlick);
    el.addEventListener('orbittap', onTap);
    return () => {
      el.removeEventListener('orbitflick', onFlick);
      el.removeEventListener('orbittap', onTap);
    };
  }, [p.reducedMotion]);
  // A newly equipped ball or trail pops into the orbits the next time Home shows.
  const lookKey = look === 'ball' ? `${skin.id}|${trail.id}` : null;
  useLayoutEffect(() => {
    if (lookKey === null || !lookChanged(lookKey) || p.reducedMotion || !stage.current) return;
    stage.current.querySelectorAll<HTMLElement>('[data-orbit-ball]').forEach((b, n) => {
      popBall(b, n * 60);
    });
  }, [lookKey]);
  // UI-16: a tap knocks 1 off; at 0 the block pops and returns with a fresh number.
  const hit = (i: number) => {
    setFloaters((fs) =>
      fs.map((f, j) => {
        if (j !== i) return f;
        if (f.hp > 1) return { ...f, hp: f.hp - 1, hits: f.hits + 1 };
        return { hp: 1 + Math.floor(Math.random() * 20), hits: 0, popped: f.popped + 1 };
      }),
    );
  };
  return (
    <main
      ref={ref}
      class={`screen home${p.hasActiveRun ? ' has-run' : ''}${p.reducedMotion ? ' still' : ''}${motion.intro ? ' intro' : ''}${beat ? ' beat' : ''}`}
      style={{
        '--phase': motion.phase,
        ...(beat ? { '--beat': `${(60 / beat.bpm).toFixed(3)}s` } : {}),
      }}
      data-testid="home"
      data-screen="HOME"
    >
      <h1 class="home-title">Bounceback</h1>
      <div class="core-stage" data-orbits="" ref={stage}>
        <div
          class="core-orbits"
          aria-hidden="true"
          data-look={look === 'ball' ? 'ball' : undefined}
        >
          <i class="ring r1" />
          <i class="ring r2" />
          <i class="ring r3" />
          {beat && <i class="beat-wave" />}
          {[0, 1, 2].map((i) => (
            <OrbitRing key={i} index={i} look={look} skin={skin} trail={trail} />
          ))}
          {FLOATERS.map(([x, y, step, , tilt], i) => {
            const f = floaters[i] ?? { hp: 1, hits: 0, popped: 0 };
            const cls = f.popped > 0 && f.hits === 0 ? ' popped' : f.hits > 0 ? ' hit' : '';
            return (
              <span
                key={`${i}-${f.popped}-${f.hits}`}
                class={`floater${cls}`}
                style={{
                  left: `${x}%`,
                  top: `${y}%`,
                  background: `var(--ramp-${step})`,
                  color: `var(--ramp-ink-${step})`,
                  '--tilt': `${tilt}deg`,
                  '--delay': `${-i * 0.7}s`,
                }}
                onClick={() => {
                  hit(i);
                }}
              >
                {f.hp}
              </span>
            );
          })}
        </div>
        <button type="button" class="core-button" aria-label="Endless" onClick={p.onEndless}>
          <i />
        </button>
      </div>
      <p class="core-hint">Tap the Core to play</p>
      {/* A segmented switch: tap a name or drag the thumb (input/devices/segmented.ts, UI-40). */}
      <div
        class={`difficulty d-${p.difficulty}`}
        role="radiogroup"
        aria-label="Difficulty"
        data-segmented=""
        style={{
          '--seg-i': String(
            Math.max(
              0,
              DIFFICULTIES.findIndex(([id]) => id === p.difficulty),
            ),
          ),
        }}
      >
        <i class="seg-thumb" aria-hidden="true" />
        {DIFFICULTIES.map(([id, name], i) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={p.difficulty === id ? 'true' : 'false'}
            class={p.difficulty === id ? 'on' : ''}
            onClick={() => {
              p.onDifficulty(id);
            }}
          >
            {name}
            <span class="pips" aria-hidden="true">
              {[0, 1, 2].map((k) => (
                <i key={k} class={k <= i ? 'pip on' : 'pip'} />
              ))}
            </span>
          </button>
        ))}
      </div>
      {p.hasActiveRun && (
        <button type="button" class="primary resume-pill" onClick={p.onResume}>
          Resume run
        </button>
      )}
      <nav class="home-nav" aria-label="Modes">
        <button
          type="button"
          class="nav-tile levels-tile"
          aria-label={`Levels, level ${p.nextLevel}, ${p.stars} of ${p.maxStars} stars`}
          data-tour="levels"
          onClick={p.onLevels}
        >
          <span class="tile-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M5 19c3 0 3-4 7-4s4-4 7-4"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
              />
              <circle cx="5" cy="19" r="2.4" />
              <circle cx="12" cy="15" r="2.4" />
              <circle cx="19" cy="11" r="2.4" />
              <path d="M18 3l1 2.2 2.4.3-1.8 1.6.5 2.4L18 8.3l-2.1 1.2.5-2.4-1.8-1.6 2.4-.3z" />
            </svg>
          </span>
          <span class="tile-text">
            <b>Levels</b>
            <small>Level {p.nextLevel}</small>
          </span>
          <span class="tile-badge">
            ★ {p.stars}/{p.maxStars}
          </span>
          <i class="tile-sheen" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="nav-tile shop-tile"
          aria-label={`Shop, ${p.coins} ${p.coins === 1 ? 'coin' : 'coins'}`}
          data-tour="shop"
          onClick={p.onShop}
        >
          <span class="tile-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M6 8h12l-1.2 11.2a1 1 0 0 1-1 .8H8.2a1 1 0 0 1-1-.8z" />
              <path
                d="M9 10V7a3 3 0 0 1 6 0v3"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              />
            </svg>
          </span>
          <span class="tile-text">
            <b>Shop</b>
            <small>New looks</small>
          </span>
          <span class="tile-badge coin">
            <i aria-hidden="true" />
            {p.coins}
          </span>
          <i class="tile-sheen" aria-hidden="true" />
        </button>
      </nav>
      {/* Two slim chips, number beside label; coins live on the Shop tile (UI-39). */}
      <div class="home-stats" data-testid="home-stats">
        <div class="stat-chip">
          <i class="stat-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M7 4h10v3a5 5 0 0 1-10 0z" />
              <path
                d="M7 6H4.5a2.5 2.5 0 0 0 3 3M17 6h2.5a2.5 2.5 0 0 1-3 3M12 12v4M8.5 20h7M9.5 16h5v4h-5z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linejoin="round"
              />
            </svg>
          </i>
          <b>{p.best}</b>
          <span>Best turn · {DIFFICULTIES.find(([id]) => id === p.difficulty)?.[1]}</span>
        </div>
        <div class="stat-chip">
          <i class="stat-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path
                d="M19 12a7 7 0 1 1-2.05-4.95M19 4v4h-4"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </i>
          <b>{p.runs}</b>
          <span>Runs · {DIFFICULTIES.find(([id]) => id === p.difficulty)?.[1]}</span>
        </div>
      </div>
      {/* Last in the DOM so D-pad focus starts on the Core; CSS shows it first, top right. */}
      <div class="home-top">
        {p.gameCenter?.available && p.gameCenter.alias !== null && p.onGameCenter && (
          <button
            type="button"
            class="icon gc-trophy"
            aria-label="Game Center leaderboards"
            onClick={() => {
              p.onGameCenter?.('leaderboards');
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 4h10v3a5 5 0 0 1-10 0z" />
              <path
                d="M7 6H4.5a2.5 2.5 0 0 0 3 3M17 6h2.5a2.5 2.5 0 0 1-3 3M12 12v4M8.5 20h7M9.5 16h5v4h-5z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linejoin="round"
              />
            </svg>
            <i class="gc-glint" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          class="icon gear"
          aria-label="Settings"
          data-tour="settings"
          onClick={p.onSettings}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
              transform="translate(-1 0)"
            />
          </svg>
          <span>Settings</span>
        </button>
      </div>
    </main>
  );
}
