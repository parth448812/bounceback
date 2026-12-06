export interface HomeProps {
  hasActiveRun: boolean;
  best: number;
  onResume: () => void;
  onEndless: () => void;
  onSettings: () => void;
}

export function Home(p: HomeProps) {
  return (
    <main class="screen home" data-testid="home" data-screen="HOME">
      <h1>Bounceback</h1>
      {p.best > 0 && <p class="sub">Best: turn {p.best}</p>}
      <nav class="menu">
        {p.hasActiveRun && (
          <button type="button" class="primary" onClick={p.onResume}>
            Resume run
          </button>
        )}
        <button type="button" class={p.hasActiveRun ? '' : 'primary'} onClick={p.onEndless}>
          Endless
        </button>
        <button type="button" onClick={p.onSettings}>
          Settings
        </button>
      </nav>
    </main>
  );
}
