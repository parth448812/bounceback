export interface HomeProps {
  hasActiveRun: boolean;
  best: number;
  runs: number;
  coins: number;
  reducedMotion: boolean;
  onResume: () => void;
  onEndless: () => void;
  onSettings: () => void;
}

/** Decorative blocks floating around the Core: [left %, top %, ramp step 1–4, HP, tilt°]. */
const FLOATERS: readonly (readonly [number, number, 1 | 2 | 3 | 4, number, number])[] = [
  [4, 10, 3, 9, -6],
  [78, 4, 1, 3, 5],
  [86, 22, 4, 15, -4],
  [2, 74, 2, 6, 4],
  [84, 78, 3, 12, -5],
  [16, 90, 1, 2, 7],
];

/** Home (GDD §10.1): the Core hero. Tapping the Core starts Endless. */
export function Home(p: HomeProps) {
  return (
    <main
      class={`screen home${p.reducedMotion ? ' still' : ''}`}
      data-testid="home"
      data-screen="HOME"
    >
      <h1 class="home-title">Bounceback</h1>
      <div class="core-stage">
        <div class="core-orbits" aria-hidden="true">
          <i class="ring r1" />
          <i class="ring r2" />
          <i class="ring r3" />
          <div class="orbit o1">
            <b />
            <b />
          </div>
          <div class="orbit o2">
            <b />
            <b />
            <b />
          </div>
          {FLOATERS.map(([x, y, step, hp, tilt], i) => (
            <span
              key={i}
              class="floater"
              style={{
                left: `${x}%`,
                top: `${y}%`,
                background: `var(--ramp-${step})`,
                color: `var(--ramp-ink-${step})`,
                '--tilt': `${tilt}deg`,
                animationDelay: `${-i * 0.7}s`,
              }}
            >
              {hp}
            </span>
          ))}
        </div>
        <button type="button" class="core-button" aria-label="Endless" onClick={p.onEndless}>
          <i />
        </button>
      </div>
      <p class="core-hint">Tap the Core to play</p>
      {p.hasActiveRun && (
        <button type="button" class="primary resume-pill" onClick={p.onResume}>
          Resume run
        </button>
      )}
      <div class="home-stats" data-testid="home-stats">
        <div>
          <b>{p.best}</b>
          <span>Best turn</span>
        </div>
        <div>
          <b>{p.runs}</b>
          <span>Runs</span>
        </div>
        <div>
          <b>{p.coins}</b>
          <span>Coins</span>
        </div>
      </div>
      <nav class="home-icons">
        <button type="button" class="icon" aria-label="Settings" onClick={p.onSettings}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"
              transform="translate(-1 0)"
            />
          </svg>
        </button>
      </nav>
    </main>
  );
}
