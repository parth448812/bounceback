import { useState } from 'preact/hooks';

export interface PauseProps {
  /** The run being paused, e.g. "Endless · Turn 34" (UI-43). */
  subtitle?: string | undefined;
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onQuit: () => void;
}

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path
      d={d}
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
);
const RESTART = 'M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4';
const GEAR =
  'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4L6.6 11a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4z';
const HOME = 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5';

/** Pause (GDD §10.1, UI-43): a card in the Run over style over the dimmed board. */
export function Pause(p: PauseProps) {
  const [confirm, setConfirm] = useState(false);
  if (confirm)
    return (
      <div class="overlay pause-overlay" data-screen="PAUSED" data-testid="pause">
        <section class="pause-card" role="dialog" aria-label="Restart run?">
          <div class="pause-ring warn" aria-hidden="true">
            {icon(RESTART)}
          </div>
          <h2>Restart this run?</h2>
          <p class="sub">This run's progress is lost.</p>
          <nav class="pause-confirm-row">
            <button type="button" class="danger" aria-label="Confirm restart" onClick={p.onRestart}>
              Restart
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirm(false);
              }}
            >
              Cancel
            </button>
          </nav>
        </section>
      </div>
    );
  return (
    <div class="overlay pause-overlay" data-screen="PAUSED" data-testid="pause">
      <section class="pause-card" role="dialog" aria-label="Paused">
        <h2 class="ro-kicker">Paused</h2>
        <div class="pause-ring" aria-hidden="true">
          <i />
          <i />
        </div>
        {p.subtitle && <p class="pause-sub">{p.subtitle}</p>}
        <nav class="pause-menu">
          <button type="button" class="primary pause-resume" onClick={p.onResume}>
            Resume
          </button>
          <div class="pause-tiles">
            <button
              type="button"
              onClick={() => {
                setConfirm(true);
              }}
            >
              {icon(RESTART)}
              Restart
            </button>
            <button type="button" onClick={p.onSettings}>
              {icon(GEAR)}
              Settings
            </button>
          </div>
          <button type="button" class="pause-quit" onClick={p.onQuit}>
            {icon(HOME)}
            Back to menu
          </button>
        </nav>
      </section>
    </div>
  );
}
