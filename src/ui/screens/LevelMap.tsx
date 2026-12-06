import { useLayoutEffect, useRef } from 'preact/hooks';
import { focusables } from '../focus';

export interface LevelNodeView {
  id: number;
  title: string;
  stars: 0 | 1 | 2 | 3;
  unlocked: boolean;
}

export interface LevelMapProps {
  levels: readonly LevelNodeView[];
  onPlay: (id: number) => void;
  onBack: () => void;
}

/** Horizontal offset (% of the path width) for node i: a gentle winding path. */
const WIND = [50, 68, 80, 68, 50, 32, 20, 32];

function nodeLabel(l: LevelNodeView): string {
  if (!l.unlocked) return `Level ${l.id}, locked`;
  if (l.stars === 0) return `Level ${l.id}, not cleared`;
  return `Level ${l.id}, ${l.stars} star${l.stars === 1 ? '' : 's'}`;
}

/**
 * Level map (GDD §10.1, UI-05): a winding path of nodes, level 1 at the bottom. Locked nodes are
 * disabled (never focusable); on entry it scrolls to and focuses the highest unlocked node.
 */
export function LevelMap({ levels, onPlay, onBack }: LevelMapProps) {
  const ref = useRef<HTMLElement>(null);
  const highest = levels.reduce((m, l) => (l.unlocked ? Math.max(m, l.id) : m), 1);
  useLayoutEffect(() => {
    const root = ref.current;
    const el = root?.querySelector<HTMLElement>(`[data-testid="level-${highest}"]`);
    if (!root || !el) return;
    el.scrollIntoView({ block: 'center' });
    for (const f of focusables(root)) f.tabIndex = f === el ? 0 : -1;
    el.focus({ preventScroll: true });
  }, [highest]);
  return (
    <main class="screen level-map" data-screen="LEVEL_MAP" data-testid="level-map" ref={ref}>
      <header class="map-header">
        <button type="button" class="icon" aria-label="Back" data-testid="back" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.5" />
          </svg>
        </button>
        <h2>Levels</h2>
      </header>
      <ol class="map-path" reversed>
        {[...levels].reverse().map((l) => (
          <li key={l.id} style={{ '--x': `${WIND[(l.id - 1) % WIND.length] ?? 50}%` }}>
            <button
              type="button"
              class={`map-node${l.unlocked ? '' : ' locked'}${l.id === highest ? ' current' : ''}`}
              data-testid={`level-${l.id}`}
              aria-label={nodeLabel(l)}
              title={l.title}
              disabled={!l.unlocked}
              onClick={() => {
                onPlay(l.id);
              }}
            >
              <b>{l.id}</b>
              <span class="node-stars" aria-hidden="true">
                {l.unlocked ? '★'.repeat(l.stars) + '☆'.repeat(3 - l.stars) : '🔒'}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </main>
  );
}
