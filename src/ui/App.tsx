import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Coach } from './components/Coach';
import { focusFirst } from './focus';
import type { HudView, UiModel } from './model';
import { GAME_TOUR, HOME_TOUR, gameTourStep } from './tour';
import { crossfade, phaseVar } from './transition';
import { Game } from './screens/Game';
import { DailyReward } from './components/DailyReward';
import { Home } from './screens/Home';
import { LevelMap } from './screens/LevelMap';
import { LevelResults } from './screens/LevelResults';
import { Pause } from './screens/Pause';
import { Results } from './screens/Results';
import { Settings } from './screens/Settings';
import { Shop } from './screens/Shop';

/** The in-game coach (GDD §10.1): its step follows the HUD (TOUR-02). */
function GameCoach(p: { hud: HudView; reducedMotion: boolean; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const next = gameTourStep(step, p.hud);
  useLayoutEffect(() => {
    if (next !== step) setStep(next);
  }, [next, step]);
  return (
    <Coach
      steps={GAME_TOUR}
      step={next}
      reducedMotion={p.reducedMotion}
      lastLabel="Got it"
      onDone={p.onDone}
    />
  );
}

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
    // A screen that placed focus itself (the level map) keeps it, and so does an open tour.
    if (document.querySelector('.coach.modal')) return;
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
            onBuyAbility={a.buyAbility}
            onFire={a.fire}
            onSwapAbility={a.swapAbility}
            onRewind={a.rewind}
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
            difficulty={v.settings.difficulty}
            onDifficulty={a.setDifficulty}
            nextLevel={newestLevel(v.levelMap.levels)}
            stars={v.levelMap.levels.reduce((n, l) => n + l.stars, 0)}
            maxStars={3 * v.levelMap.levels.length}
            gameCenter={v.gameCenter}
            onGameCenter={a.showGameCenter}
            equipped={v.cosmetics.equipped}
            beat={model.beat}
            onOrbitTouch={a.orbitTouch}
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
            store={v.store}
            onBuyProduct={a.buyProduct}
            onRestore={a.restorePurchases}
            onRedeem={a.redeemCode}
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
        {v.screen === 'PAUSED' && (
          <Pause
            subtitle={
              hud
                ? `${hud.level === null ? 'Endless' : `Level ${hud.level}`} · Turn ${hud.turn}`
                : undefined
            }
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
            coins={v.coins}
            owned={v.cosmetics.owned}
            exportCode={a.exportCode}
            onImport={a.importCode}
            onReset={a.resetProgress}
            onReplayTour={a.replayTour}
            gameCenter={v.gameCenter}
            onGameCenter={a.showGameCenter}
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
            wallet={v.coins}
            rewindPrice={v.rewindOffer?.price ?? null}
            onRewind={a.rewind}
          />
        )}
        {v.screen === 'RESULTS' && v.results && (
          <Results
            {...v.results}
            wallet={v.coins}
            continuePrice={v.continueOffer?.price ?? null}
            adAvailable={v.adAvailable}
            onContinue={a.continueRun}
            onWatchAd={a.watchAd}
            rewindPrice={v.rewindOffer?.price ?? null}
            onRewind={a.rewind}
            onPlayAgain={a.playAgain}
            onHome={a.home}
          />
        )}
        {v.tour === 'home' && v.screen === 'HOME' && (
          <Coach
            steps={HOME_TOUR}
            modal
            reducedMotion={v.settings.reducedMotion}
            lastLabel="Let's play"
            onDone={() => {
              a.finishTour('home');
            }}
          />
        )}
        {v.screen === 'HOME' && v.tour === null && v.daily && a.claimDaily && (
          <DailyReward
            {...v.daily}
            reducedMotion={v.settings.reducedMotion}
            onClaim={a.claimDaily}
          />
        )}
        {v.tour === 'game' && v.screen === 'GAME' && hud && (
          <GameCoach
            hud={hud}
            reducedMotion={v.settings.reducedMotion}
            onDone={() => {
              a.finishTour('game');
            }}
          />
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

/** The newest unlocked level (the Levels tile on Home). */
function newestLevel(levels: readonly { id: number; unlocked: boolean }[]): number {
  let n = 1;
  for (const l of levels) if (l.unlocked) n = Math.max(n, l.id);
  return n;
}
