import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { focusFirst } from './focus';
import type { UiModel } from './model';
import { crossfade, phaseVar } from './transition';
import { Game } from './screens/Game';
import { Home } from './screens/Home';
import { LevelMap } from './screens/LevelMap';
import { LevelResults } from './screens/LevelResults';
import { Pause } from './screens/Pause';
import { PreRun } from './screens/PreRun';
import { Results } from './screens/Results';
import { Settings } from './screens/Settings';
import { Shop } from './screens/Shop';

export function App({ model }: { model: UiModel }) {
  const [, setTick] = useState(0);
  const lastScreen = useRef(model.view().screen);
  const ref = useRef<HTMLDivElement>(null);
  const fade = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bump = () => {
      const view = model.view();
      const from = lastScreen.current;
      if (view.screen !== from) {
        lastScreen.current = view.screen;
        // Screen changes crossfade (GDD §10.1, UI-15): the old UI is cloned into the fade layer
        // before the new screen renders, so the new one is live at once.
        if (ref.current && fade.current)
          crossfade(ref.current, fade.current, {
            reducedMotion: view.settings.reducedMotion,
            from,
            to: view.screen,
            phase: phaseVar(performance.now()),
          });
      }
      setTick((n) => n + 1);
    };
    const off = model.subscribe(bump);
    bump(); // catch changes made before this effect subscribed
    return off;
  }, [model]);
  const v = model.view();
  const a = model.actions;
  // Menus get focus on entry so a D-pad or keyboard works immediately (UI-08). Layout effect:
  // focus must land before the next key press, not after the next paint.
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('reduce-motion', v.settings.reducedMotion);
    const el = ref.current?.querySelector(`[data-screen="${v.screen}"]`);
    // A screen that placed focus itself (the level map) keeps it.
    if (el && v.screen !== 'GAME' && !el.contains(document.activeElement)) focusFirst(el);
  }, [v.screen]);
  const hud = model.hud();
  return (
    <>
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
            onShop={a.openShop}
          />
        )}
        {v.screen === 'SHOP' && (
          <Shop
            coins={v.coins}
            owned={v.cosmetics.owned}
            equipped={v.cosmetics.equipped}
            theme={v.settings.theme}
            reducedMotion={v.settings.reducedMotion}
            onBuy={a.buy}
            onEquip={a.equip}
            onBack={a.closeShop}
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
            owned={v.cosmetics.owned}
            exportCode={a.exportCode}
            onImport={a.importCode}
            onReset={a.resetProgress}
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
      <div class="ui-fade" ref={fade} aria-hidden="true" />
    </>
  );
}
