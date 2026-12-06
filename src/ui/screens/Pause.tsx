import { useState } from 'preact/hooks';

export interface PauseProps {
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onQuit: () => void;
}

export function Pause(p: PauseProps) {
  const [confirm, setConfirm] = useState(false);
  if (confirm)
    return (
      <div class="overlay" data-screen="PAUSED" data-testid="pause">
        <section class="panel" role="dialog" aria-label="Restart run?">
          <h2>Restart this run?</h2>
          <nav class="menu">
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
    <div class="overlay" data-screen="PAUSED" data-testid="pause">
      <section class="panel" role="dialog" aria-label="Paused">
        <h2>Paused</h2>
        <nav class="menu">
          <button type="button" class="primary" onClick={p.onResume}>
            Resume
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirm(true);
            }}
          >
            Restart
          </button>
          <button type="button" onClick={p.onSettings}>
            Settings
          </button>
          <button type="button" onClick={p.onQuit}>
            Back to menu
          </button>
        </nav>
      </section>
    </div>
  );
}
