import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { focusFirst } from './focus';
import type { UiModel } from './model';
import { runTransition } from './transition';
import { Game } from './screens/Game';
import { Home } from './screens/Home';
import { LevelMap } from './screens/LevelMap';
import { LevelResults } from './screens/LevelResults';
import { Pause } from './screens/Pause';
import { PreRun } from './screens/PreRun';
import { Results } from './screens/Results';
import { Settings } from './screens/Settings';

export function App({ model }: { model: UiModel }) {
  const [, setTick] = useState(0);
  const lastScreen = useRef(model.view().screen);
  /** Resolves the running view transition's update once the new screen has rendered. */
  const pending = useRef<(() => void) | null>(null);
  useEffect(() => {
    const bump = () => {
      const view = model.view();
      if (view.screen === lastScreen.current) {
        setTick((n) => n + 1);
        return;
      }
      lastScreen.current = view.screen;
      // Screen changes animate (GDD §10.1, UI-15).
      runTransition(
        document,
        view.settings.reducedMotion,
        () =>
          new Promise<void>((resolve) => {
            pending.current?.();
            pending.current = resolve;
            setTick((n) => n + 1);
            setTimeout(() => {
              if (pending.current === resolve) pending.current = null;
              resolve();
            }, 300);
          }),
      );
    };
    const off = model.subscribe(bump);
    bump(); // catch changes made before this effect subscribed
    return off;
  }, [model]);
  const v = model.view();
  const a = model.actions;
  const ref = useRef<HTMLDivElement>(null);
  // Menus get focus on entry so a D-pad or keyboard works immediately (UI-08). Layout effect:
  // focus must land before the next key press, not after the next paint.
  useLayoutEffect(() => {
    pending.current?.();
    pending.current = null;
    const html = document.documentElement;
    html.classList.toggle('reduce-motion', v.settings.reducedMotion);
    html.classList.toggle('vt', 'startViewTransition' in document);
    const el = ref.current?.querySelector(`[data-screen="${v.screen}"]`);
    // A screen that placed focus itself (the level map) keeps it.
    if (el && v.screen !== 'GAME' && !el.contains(document.activeElement)) focusFirst(el);
  }, [v.screen]);
  const hud = model.hud();
  return (
    <div class="ui-root" ref={ref}>
      {(v.screen === 'GAME' || v.screen === 'PAUSED') && hud && (
        <Game
          hud={hud}
          leftHanded={v.settings.leftHanded}
          reducedMotion={v.settings.reducedMotion}
          onPause={a.pause}
          onTurbo={a.turbo}
          onRecall={a.recall}
          onAbility={a.ability}
        />
      )}
      {v.screen === 'HOME' && (
        <Home
          hasActiveRun={v.hasActiveRun}
          best={v.best}
          runs={v.runs}
          coins={v.coins}
          reducedMotion={v.settings.reducedMotion}
          onResume={a.resume}
          onEndless={a.endless}
          onSettings={a.openSettings}
          onLevels={a.openLevels}
        />
      )}
      {v.screen === 'LEVEL_MAP' && (
        <LevelMap
          levels={v.levelMap.levels}
          reducedMotion={v.settings.reducedMotion}
          onPlay={a.playLevel}
          onBack={a.levelsBack}
        />
      )}
      {v.screen === 'PRE_RUN' && (
        <PreRun
          abilities={v.abilities}
          selected={v.lastAbility}
          onStart={a.preRunStart}
          onBack={a.preRunBack}
        />
      )}
      {v.screen === 'PAUSED' && (
        <Pause
          onResume={a.resumeGame}
          onRestart={a.restart}
          onSettings={a.openSettings}
          onQuit={a.quit}
        />
      )}
      {v.screen === 'SETTINGS' && (
        <Settings
          settings={v.settings}
          version={v.version}
          onChange={a.updateSettings}
          onBack={a.closeSettings}
        />
      )}
      {v.screen === 'RESULTS' && v.levelResults && (
        <LevelResults
          {...v.levelResults}
          onNext={a.nextLevel}
          onRetry={a.retryLevel}
          onMap={a.toMap}
        />
      )}
      {v.screen === 'RESULTS' && v.results && (
        <Results {...v.results} onPlayAgain={a.playAgain} onHome={a.home} />
      )}
      {v.toast && (
        <div class="toast" role="status">
          {v.toast}
        </div>
      )}
    </div>
  );
}
