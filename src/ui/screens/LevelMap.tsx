import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { focusables } from '../focus';
import { firstVisit, phaseVar, pinLoops } from '../transition';

export interface LevelNodeView {
  id: number;
  title: string;
  stars: 0 | 1 | 2 | 3;
  unlocked: boolean;
}

export interface LevelMapProps {
  levels: readonly LevelNodeView[];
  reducedMotion?: boolean;
  onPlay: (id: number) => void;
  onBack: () => void;
}

/** Horizontal offset (% of the path width) for node i: a gentle winding path. */
const WIND = [50, 68, 80, 68, 50, 32, 20, 32];
/** Row height in px; the trail's viewBox uses the same unit vertically. */
const ROW = 84;

const windX = (id: number): number => WIND[(id - 1) % WIND.length] ?? 50;

function nodeLabel(l: LevelNodeView): string {
  if (!l.unlocked) return `Level ${l.id}, locked`;
  if (l.stars === 0) return `Level ${l.id}, not cleared`;
  return `Level ${l.id}, ${l.stars} star${l.stars === 1 ? '' : 's'}`;
}

/**
 * The trail through the node centres (UI-18, Tech Spec §7.5): `xs[i]` is level i+1's x in % of the
 * width, level 1 at the bottom of a `100 × ROW·n` box. Smooth vertical cubics between neighbours,
 * split at node `current` into the cleared part (`done`) and the part ahead.
 */
export function mapTrail(xs: readonly number[], current: number): { done: string; ahead: string } {
  const n = xs.length;
  const y = (i: number) => (n - 1 - i) * ROW + ROW / 2;
  const build = (from: number, to: number): string => {
    if (to <= from) return '';
    let d = `M${xs[from] ?? 50} ${y(from)}`;
    for (let i = from + 1; i <= to; i++) {
      const x0 = xs[i - 1] ?? 50;
      const x1 = xs[i] ?? 50;
      d += `C${x0} ${y(i - 1) - ROW / 2} ${x1} ${y(i) + ROW / 2} ${x1} ${y(i)}`;
    }
    return d;
  };
  return { done: build(0, current), ahead: build(current, n - 1) };
}

function Stars({ n }: { n: number }) {
  return (
    <span class="node-stars" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <i key={i} class={i < n ? 'on' : ''} style={{ '--d': `${i * 0.08}s` }}>
          ★
        </i>
      ))}
    </span>
  );
}

function Lock() {
  return (
    <svg class="node-lock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4" />
    </svg>
  );
}

/**
 * Level map (GDD §10.1, UI-05, UI-18): a winding path of block nodes, level 1 at the bottom, joined
 * by a glowing trail. Locked nodes are disabled (never focusable); on entry it scrolls to and
 * focuses the newest unlocked node, drawn as a mini Core with a title callout.
 */
export function LevelMap({ levels, reducedMotion = false, onPlay, onBack }: LevelMapProps) {
  const ref = useRef<HTMLElement>(null);
  // Set once per mount: the intro plays on the first visit only, loops keep their phase (UI-19).
  const [motion] = useState(() => {
    const at = performance.now();
    return {
      intro: firstVisit('LEVEL_MAP'),
      phase: phaseVar(at),
      at,
    };
  });
  const highest = levels.reduce((m, l) => (l.unlocked ? Math.max(m, l.id) : m), 1);
  // The Core marks the next level to play; once the last level is cleared there is none (UI-36).
  const playNext = levels.find((l) => l.id === highest)?.stars === 0 ? highest : -1;
  const stars = levels.reduce((s, l) => s + l.stars, 0);
  const maxStars = levels.length * 3;
  const trail = mapTrail(
    levels.map((l) => windX(l.id)),
    Math.max(
      0,
      levels.findIndex((l) => l.id === highest),
    ),
  );
  // Loops start at the mount time their --phase was taken, not frames later (UI-63).
  useLayoutEffect(() => {
    if (ref.current) pinLoops(ref.current, motion.at);
  }, [motion]);
  useLayoutEffect(() => {
    const root = ref.current;
    const el = root?.querySelector<HTMLElement>(`[data-testid="level-${highest}"]`);
    if (!root || !el) return;
    el.scrollIntoView({ block: 'center' });
    for (const f of focusables(root)) f.tabIndex = f === el ? 0 : -1;
    el.focus({ preventScroll: true });
  }, [highest]);
  return (
    <main
      class={`screen level-map${reducedMotion ? ' still' : ''}${motion.intro ? ' intro' : ''}`}
      style={{ '--phase': motion.phase }}
      data-screen="LEVEL_MAP"
      data-testid="level-map"
      ref={ref}
    >
      <div class="map-sky" aria-hidden="true" />
      <header class="map-header">
        <button type="button" class="icon" aria-label="Back" data-testid="back" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.5" />
          </svg>
        </button>
        <h2>Levels</h2>
        <div
          class="map-stars"
          data-testid="map-stars"
          role="img"
          aria-label={`${stars} of ${maxStars} stars`}
        >
          <span class="map-stars-count">
            <i>★</i> {stars} / {maxStars}
          </span>
          <span class="map-progress">
            <span style={{ width: `${maxStars ? (100 * stars) / maxStars : 0}%` }} />
          </span>
        </div>
      </header>
      <div class="map-scroll" data-keep-scroll>
        <div class="map-track" style={{ height: `${levels.length * ROW}px` }}>
          <svg
            class="map-trail"
            data-testid="map-trail"
            viewBox={`0 0 100 ${levels.length * ROW}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path class="trail-ahead" d={trail.ahead} />
            <path class="trail-glow" d={trail.done} />
            <path class="trail-done" d={trail.done} />
          </svg>
          <ol class="map-path" reversed>
            {[...levels].reverse().map((l) => {
              const current = l.id === playNext;
              const x = windX(l.id);
              const cls =
                'map-node' +
                (l.unlocked ? '' : ' locked') +
                (current ? ' current' : '') +
                (l.stars === 3 ? ' perfect' : '');
              return (
                <li
                  key={l.id}
                  style={{ '--x': `${x}%`, '--i': `${Math.min(Math.abs(l.id - highest), 12)}` }}
                  class={x > 50 ? 'right' : 'left'}
                >
                  <button
                    type="button"
                    class={cls}
                    data-testid={`level-${l.id}`}
                    data-tone={String(((l.id - 1) % 4) + 1)}
                    aria-label={nodeLabel(l)}
                    aria-current={current ? 'step' : undefined}
                    title={l.title}
                    disabled={!l.unlocked}
                    onClick={() => {
                      onPlay(l.id);
                    }}
                  >
                    <span class="node-body" aria-hidden="true">
                      {current && (
                        <>
                          <span class="node-ring" />
                          <span class="node-orbit">
                            <b />
                          </span>
                        </>
                      )}
                      <span class="node-face">{l.unlocked ? <b>{l.id}</b> : <Lock />}</span>
                      {l.unlocked && !current && <Stars n={l.stars} />}
                    </span>
                  </button>
                  {current && (
                    <div class="map-callout" data-testid="map-callout" aria-hidden="true">
                      <strong>{l.title}</strong>
                      <span>Tap to play</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </main>
  );
}
