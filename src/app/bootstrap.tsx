// Browser bootstrap (Architecture §3.1): platform → save → renderer → UI → FSM HOME.
// Runs only in a real browser/WebView; E2E covers it.
import { Capacitor } from '@capacitor/core';
import { loadBundledFonts } from './fonts';
import { render } from 'preact';
import { version } from '../../package.json';
import {
  ABILITY_CHARGE_PER_BALL,
  ENDLESS_LAUNCH_X,
  LAUNCH_Y,
  dangerColumns,
  stateHash,
  type RunState,
  type Vec2,
} from '../core/index';
import { GamepadDevice } from '../input/devices/gamepad';
import { KeysDevice } from '../input/devices/keys';
import { enableActiveStates, onGesture } from '../input/devices/press';
import { FIRE_GUARD_MS, PointerDevice } from '../input/devices/pointer';
import { attachAimSlider } from '../input/devices/aimSlider';
import { attachSegmentedDrag } from '../input/devices/segmented';
import { attachTiltDrag } from '../input/devices/tilt';
import { attachOrbitTouch } from '../input/devices/orbitTouch';
import type { InputMode, Intent } from '../input/intents';
import { SaveStore, loadSave } from '../meta/save';
import { ENDLESS_PICKUP_MULTIPLIER } from '../meta/economy';
import type { FormFactor, Platform } from '../platform/types';
import { isStoreProduct } from '../platform/types';
import { createWebPlatform } from '../platform/web';
import { inRect, layout, type Handed, type Insets, type Layout } from '../render/layout';
import { BallTrail } from '../render/motion';
import { Renderer } from '../render/stage';
import { App } from '../ui/App';
import { navigate, selectFocused } from '../ui/focus';
import type { HudView, UiModel } from '../ui/model';
import { applyTheme } from '../ui/theme';
import { finishIntro } from '../ui/bootIntro';
import { textScale } from '../ui/textSize';
import { AppController } from './app';
import { installErrorHandlers, showErrorBanner } from './crash';
import { LogBuffer } from './errors';
import { feedbackFor } from './feedback';
import { AudioDirector, autoStartAudio } from './audioDirector';
import { SfxGate } from './sfxGate';
import { PerfMonitor } from '../render/juice';
import { HapticGate } from './haptics';
import { Loop } from './loop';
import { introEpoch, setEpoch } from '../ui/transition';

export interface Booted {
  app: AppController;
  layout(): Layout;
  /** Screen (viewport) position of a world point. */
  toClient(p: Vec2): Vec2;
  hash(): string | null;
  /** Run any queued frame work now (tests). */
  frame(): void;
}

function readInsets(probe: HTMLElement, override: string | null): Insets {
  if (override) {
    const [top = 0, right = 0, bottom = 0, left = 0] = override.split(',').map(Number);
    return { top, right, bottom, left };
  }
  const cs = getComputedStyle(probe);
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
}

function setRectVars(
  el: HTMLElement,
  name: string,
  r: { x: number; y: number; w: number; h: number },
) {
  el.style.setProperty(`--${name}-x`, `${r.x}px`);
  el.style.setProperty(`--${name}-y`, `${r.y}px`);
  el.style.setProperty(`--${name}-w`, `${r.w}px`);
  el.style.setProperty(`--${name}-h`, `${r.h}px`);
}

/** Resolves once Home has mounted and had a frame to paint (or after 30 frames without it). */
function homePainted(): Promise<void> {
  return new Promise((done) => {
    const check = (framesLeft: number) => {
      requestAnimationFrame(() => {
        if (!document.querySelector('.home .core-stage') && framesLeft > 0) check(framesLeft - 1);
        else done();
      });
    };
    check(30);
  });
}

/**
 * Boot intro (GDD §10.1a): index.html has been playing it since first paint; once Home has had a
 * frame to lay out, glide it onto Home and remove it. Dev/E2E `?intro=off` drops it at once.
 * Resolves once Home shows (Game Center signs in then, RULE-META-12).
 */
async function handOverIntro(skip: boolean, reducedMotion: boolean): Promise<void> {
  const html = document.documentElement;
  if (skip) {
    document.getElementById('boot-intro')?.remove();
    delete html.dataset['intro'];
    await homePainted();
    return;
  }
  const reduce = reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Home mounts on Preact's next render: give it a few frames before measuring it.
  await homePainted();
  await finishIntro(document, {
    elapsedMs: performance.now(),
    reducedMotion: reduce,
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  });
}

export async function bootstrap(root: HTMLElement, formFactor: FormFactor): Promise<Booted> {
  const logs = new LogBuffer();
  const log = (m: string) => {
    logs.add(m);
  };
  // ERR-02: every uncaught error and rejection goes to the ring buffer; errors show a banner.
  const reload = () => {
    location.reload();
  };
  installErrorHandlers(window, {
    log,
    onError: () => {
      showErrorBanner(document, { reload });
    },
  });

  const platform: Platform = Capacitor.isNativePlatform()
    ? (await import('../platform/native')).createNativePlatform(formFactor)
    : createWebPlatform(formFactor);
  const loaded = await loadSave(platform.storage, platform.clock);
  // A failed storage read must not be written over (SAV-23).
  const store = new SaveStore(platform.storage, platform.clock, loaded.save, {
    persist: !loaded.readFailed,
  });
  const app = new AppController({ platform, store, dev: import.meta.env.DEV, log });
  applyTheme(document.documentElement, store.get().settings.theme);

  root.replaceChildren();
  root.classList.add('app-root');
  const stage = document.createElement('div');
  stage.className = 'stage';
  const uiEl = document.createElement('div');
  uiEl.className = 'ui';
  const probe = document.createElement('div');
  probe.className = 'safe-probe';
  root.append(stage, uiEl, probe);

  const params = new URLSearchParams(location.search);
  const allowOverrides = import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS === '1';
  const insetOverride = allowOverrides ? params.get('insets') : null;
  // Dev/E2E only: `?tour=off` starts without the first-time tours (Tech Spec §7.5).
  if (allowOverrides && params.get('tour') === 'off') {
    const { onboarding } = store.get();
    if (!onboarding.home) app.finishTour('home');
    if (!onboarding.game) app.finishTour('game');
  }
  // Dev/E2E only: `?board=prf04` offers the PRF-04 300-ball board as the saved run (QA-T5-03).
  if (allowOverrides && params.get('board') === 'prf04') {
    const { perfBoardSnapshot } = await import('./perfBoard');
    store.update((s) => {
      s.activeRun = perfBoardSnapshot();
      s.activeMove = null;
      s.activeRecorded = null;
    });
  }
  enableActiveStates(document);
  // Audio (GDD §14): in the app it starts at launch when Sound or Music is on (MUS-08); otherwise,
  // and on the web, on the first tap. Every later tap re-unlocks it, which resumes a context iOS
  // interrupted (MUS-07).
  const audioDirector = new AudioDirector(
    platform.audio,
    new SfxGate(platform.audio, () => store.get().settings.sound),
  );
  let audioDanger = false;
  let audioStarted = false;
  // Screens, danger, theme and audio settings → music, pack and volumes (GDD §14).
  const syncAudio = () => {
    audioDirector.apply(app.fsm.state, audioDanger, store.get().settings);
  };
  const startAudio = () => {
    audioStarted = true;
    void platform.audio.unlock().then(() => {
      audioDirector.unlocked(app.fsm.state);
    });
  };
  // Another app playing audio (Spotify, a mini player): our music steps aside, and comes back
  // (restarting the context if iOS interrupted it) once that audio stops or is paused (MUS-04/07).
  const otherAudio = (playing: boolean) => {
    audioDirector.setOtherAudio(playing);
    syncAudio();
    if (!playing && audioStarted) startAudio();
  };
  let focusCheckedAt = -Infinity;
  const checkOtherAudio = () => {
    focusCheckedAt = performance.now();
    void platform.audioFocus.otherAudioPlaying().then(otherAudio);
  };
  platform.audioFocus.onChange(otherAudio);
  platform.lifecycle.onForeground(checkOtherAudio);
  checkOtherAudio();
  syncAudio();
  app.subscribe(syncAudio);
  if (autoStartAudio(platform.isNative, store.get().settings)) startAudio();
  onGesture(document, () => {
    startAudio();
    if (performance.now() - focusCheckedAt > 1000) checkOtherAudio();
  });

  // The board's bitmap numbers are drawn from GAME_FONT once: wait (briefly) for Fredoka first.
  // Every weight loads now, so no screen fetches a font file later (UI-41, E2E-06).
  await loadBundledFonts(typeof document === 'undefined' ? undefined : document);
  const renderer = await Renderer.create(stage);
  renderer.setTheme(store.get().settings.theme);
  renderer.setReducedMotion(store.get().settings.reducedMotion);
  // Theme and cosmetics follow the save, whoever changed it: Settings, Shop, import or reset.
  let looks = '';
  const applyLooks = () => {
    const s = store.get();
    const key = `${s.settings.theme}|${s.cosmetics.equipped.ball}|${s.cosmetics.equipped.trail}`;
    if (key === looks) return;
    const [prevTheme] = looks.split('|');
    looks = key;
    if (prevTheme !== s.settings.theme) {
      applyTheme(document.documentElement, s.settings.theme);
      renderer.setTheme(s.settings.theme);
    }
    renderer.setCosmetics(s.cosmetics.equipped.ball, s.cosmetics.equipped.trail);
  };
  applyLooks();
  app.subscribe(applyLooks);
  // Text size (QA-T6-08): menus zoom by --text-scale too. On iOS the system body font follows the
  // iPhone's Text Size (Dynamic Type); it is measured at start and on every return to the app.
  const textProbe = document.createElement('div');
  textProbe.className = 'text-probe';
  textProbe.setAttribute('aria-hidden', 'true');
  root.append(textProbe);
  const appleBody = typeof CSS !== 'undefined' && CSS.supports('font', '-apple-system-body');
  let systemBodyPx: number | null = null;
  const measureSystemText = () => {
    systemBodyPx = appleBody ? parseFloat(getComputedStyle(textProbe).fontSize) : null;
  };
  let textKey = '';
  const applyTextScale = () => {
    const k = String(textScale(store.get().settings.textSize, systemBodyPx));
    if (k === textKey) return;
    textKey = k;
    document.documentElement.style.setProperty('--text-scale', k);
  };
  measureSystemText();
  applyTextScale();
  app.subscribe(applyTextScale);
  platform.lifecycle.onForeground(() => {
    measureSystemText();
    applyTextScale();
  });
  let L = layout({ w: 1, h: 1 }, { top: 0, right: 0, bottom: 0, left: 0 }, formFactor);
  // The side column follows Left-handed HUD (GDD §10.4), so that setting re-lays out too.
  let handed: Handed = store.get().settings.leftHanded ? 'left' : 'right';
  const relayout = () => {
    L = layout(
      { w: root.clientWidth, h: root.clientHeight },
      readInsets(probe, insetOverride),
      formFactor,
      handed,
    );
    document.documentElement.style.setProperty('--ui-scale', String(L.uiScale));
    document.documentElement.dataset['arrangement'] = L.arrangement;
    setRectVars(root, 'board', L.boardRect);
    setRectVars(root, 'hud', L.hudRect);
    setRectVars(root, 'tray', L.trayRect);
    setRectVars(root, 'bar', L.bottomBarRect);
    renderer.resize(L);
    drawNow();
  };

  // ---- input ------------------------------------------------------------------------------
  const mode = (): InputMode =>
    app.fsm.state === 'GAME' && app.session ? app.session.input.mode() : 'menu';
  // An open Home tour takes menu input (Back = Skip tour).
  const screenEl = () =>
    uiEl.querySelector('.coach.modal .coach-card') ??
    uiEl.querySelector(`[data-screen="${app.fsm.state}"]`) ??
    uiEl;
  let hudDirty = true;
  const onIntent = (i: Intent) => {
    if (app.fsm.state === 'GAME' && app.session) {
      app.session.input.handle(i);
      hudDirty = true;
      drawNow();
      return;
    }
    if (i.t === 'Nav') navigate(screenEl(), i.dir);
    else if (i.t === 'Select') selectFocused(screenEl());
    else if (i.t === 'Back') {
      const skip = uiEl.querySelector<HTMLElement>('.coach.modal .coach-skip');
      if (skip) skip.click();
      else app.back();
    }
  };
  const pointer = new PointerDevice(
    {
      layout: () => L,
      mode,
      launchPoint: () => ({ x: app.session?.run.state.launchX ?? ENDLESS_LAUNCH_X, y: LAUNCH_Y }),
      trayHit: (p) => {
        const card = uiEl.querySelector('[data-testid="tray-active"]');
        if (card) {
          const r = card.getBoundingClientRect();
          const o = root.getBoundingClientRect();
          if (inRect({ x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height }, p))
            return 'active';
        }
        return inRect(L.trayRect, p) ? 'tray' : null;
      },
      aimBarHit: (p) => {
        const bar = uiEl.querySelector('[data-testid="aim-bar"]');
        if (!bar) return null;
        const r = bar.getBoundingClientRect();
        const o = root.getBoundingClientRect();
        const x = r.left - o.left;
        if (!inRect({ x, y: r.top - o.top, w: r.width, h: r.height }, p)) return null;
        return p.x < x + r.width / 2 ? 'left' : 'right';
      },
      pieceAt: (c) => {
        const t = app.session?.run.state.pieces.tentative;
        if (!t || t.type === 'portal') return null;
        if (t.at.row !== c.row || t.at.col !== c.col) return null;
        return t.type === 'mirror' ? 'mirror' : 'other';
      },
      now: () => platform.clock.now(),
    },
    onIntent,
  );
  pointer.attach(root);
  attachSegmentedDrag(uiEl);
  attachTiltDrag(uiEl);
  attachOrbitTouch(uiEl);
  attachAimSlider(uiEl, onIntent);
  const keys = new KeysDevice({ mode }, onIntent, platform.clock);
  keys.attach(window);
  const pad = new GamepadDevice({ mode }, onIntent, platform.clock);

  // ---- loop + drawing ----------------------------------------------------------------------
  let lastRunVersion = -1;
  let lastSession: unknown = null;
  let hudSig = '';
  const dangerScratch: number[] = [];
  const inDanger = (st: RunState): boolean =>
    (st.phase === 'AIMING' || st.phase === 'RESOLVING') && dangerColumns(st, dangerScratch) > 0;
  const haptics = new HapticGate(platform.haptics, () => store.get().settings.haptics);
  // Performance mode (Tech Spec §7.5): always on TV, else once play runs slow for 3 s.
  const perf = new PerfMonitor(platform.formFactor === 'tv');
  renderer.setPerformanceMode(perf.on);
  const trail = new BallTrail();
  // The fine-aim readout (RULE-AIM-07) to 0.1°, so the HUD only re-renders when it changes.
  const aimDegrees = (d: number | null): number | null =>
    d === null ? null : Math.round(d * 10) / 10;
  const hud = (): HudView | null => {
    const s = app.session;
    if (!s) return null;
    const st = s.run.state;
    return {
      turn: st.turn,
      balls: st.ballCount,
      resolving: st.phase === 'RESOLVING',
      canRecall: st.phase === 'RESOLVING' && st.turnTick >= 240,
      turbo: st.turbo,
      queue: s.run.pieceQueue(),
      placing: s.placement.active(),
      portalExit: s.placement.state === 'PLACING_EXIT',
      placed: st.pieces.tentative !== null,
      // Endless pickups pay double at the run's end (RULE-META-03), so the HUD counts them that way.
      coins:
        s.run.config.mode.kind === 'endless'
          ? ENDLESS_PICKUP_MULTIPLIER * st.coinsThisRun
          : st.coinsThisRun,
      ability: {
        id: s.run.config.ability,
        charge: st.meter.charge,
        cap: ABILITY_CHARGE_PER_BALL * st.ballCount,
        armed: st.pendingAbility !== null,
      },
      danger: inDanger(st),
      level: app.levelId(),
      abilityPrice: app.abilityPrice(),
      freeAbility: app.freeAbility(),
      wallet: store.get().coins,
      aimDeg: aimDegrees(s.aim.degrees()),
      rewind: app.rewindOffer(),
      lastShotDeg:
        s.lastShot && st.phase === 'AIMING'
          ? aimDegrees((Math.atan2(-s.lastShot.y, s.lastShot.x) * 180) / Math.PI)
          : null,
      canSwapAbility: app.canSwapAbility(),
    };
  };
  let loopAlpha = (): number => 0;
  function drawNow(): void {
    const s = app.session;
    if (!s) {
      renderer.render();
      return;
    }
    if (s !== lastSession || s.runVersion !== lastRunVersion) {
      audioDirector.turnEnded();
      renderer.reset();
      lastSession = s;
      lastRunVersion = s.runVersion;
    }
    const guide =
      app.fsm.state === 'GAME' || app.fsm.state === 'PAUSED'
        ? s.aim.preview(s.run, store.get().settings.aimGuide)
        : null;
    renderer.draw(
      s.run.state,
      {
        guide: s.placement.active() ? null : guide,
        lastShot: s.placement.active() ? null : app.lastShotPreview(),
        ghost: s.placement.ghost(),
        dimTentative: s.placement.state === 'PLACING_EXIT',
        trail,
        alpha: loopAlpha(),
      },
      platform.clock.now(),
    );
    const h = hud();
    const danger = h?.danger ?? false;
    if (danger !== audioDanger) {
      audioDanger = danger;
      syncAudio();
    }
    const sig = h
      ? `${h.turn}|${h.balls}|${h.resolving}|${h.canRecall}|${h.turbo}|${h.queue.join()}|${h.placing}|${h.portalExit}|${h.placed}|${h.coins}|${h.ability.charge}|${h.ability.armed}|${h.danger}|${h.level}|${h.abilityPrice}|${h.freeAbility}|${h.wallet}|${h.aimDeg}|${h.canSwapAbility}|${h.rewind?.price}|${h.rewind?.turn}|${h.lastShotDeg}`
      : '';
    if (hudDirty || sig !== hudSig) {
      hudSig = sig;
      hudDirty = false;
      app.notify();
    }
  }
  const loop = new Loop({
    raf: (cb) => window.requestAnimationFrame(cb),
    caf: (id) => {
      window.cancelAnimationFrame(id);
    },
    step: () => {
      const s = app.session;
      if (!s) return;
      trail.capture(s.run.state.balls);
      s.step();
    },
    multiplier: () => app.session?.run.speedMultiplier() ?? 1,
    afterFrame: () => {
      pointer.frameShown(); // RULE-AIM-08: the fire guard lasts at least two drawn frames
      pad.poll(GamepadDevice.read(navigator));
      const s = app.session;
      if (!s) return;
      const events = s.endFrame();
      const now = platform.clock.now();
      if (!perf.on && perf.frame(now)) renderer.setPerformanceMode(true);
      renderer.consume(events, now);
      for (const e of events) {
        const fb = feedbackFor(e);
        if (fb.haptic) haptics.play(fb.haptic, now);
        if (fb.sfx) audioDirector.cue(fb.sfx, now);
        if (e.t === 'turnEnded') audioDirector.turnEnded();
        if (e.t === 'turnEnded' && s.run.state.phase === 'AIMING')
          haptics.turnStart(s.run.state.turn, inDanger(s.run.state));
      }
      drawNow();
    },
    // ERR-04: a throwing frame resets the turn; repeated ones stop the game with the banner.
    onError: (e) => {
      if (app.frameError(e)) return;
      loop.stop();
      showErrorBanner(document, { reload });
    },
  });
  loopAlpha = () => loop.alpha();
  app.fsm.subscribe((to) => {
    syncAudio();
    pointer.reset();
    keys.releaseAll();
    if (to === 'GAME') {
      pointer.guardBoard(FIRE_GUARD_MS); // RULE-AIM-08: a double tap's second tap can't fire
      loop.start();
      renderer.setActive(true);
    } else {
      loop.stop();
      renderer.setActive(false);
      perf.pause();
    }
    drawNow();
  });

  // ---- UI ------------------------------------------------------------------------------------
  const model: UiModel = {
    view: () => ({ ...app.view(), version }),
    hud,
    subscribe: (fn) => app.subscribe(fn),
    beat: () => platform.audio.beatClock(),
    actions: {
      orbitTouch: () => {
        haptics.play('light', performance.now());
      },
      endless: () => {
        app.endless();
      },
      openLevels: () => {
        app.openLevels();
      },
      levelsBack: () => {
        app.levelsBack();
      },
      playLevel: (id) => {
        app.playLevel(id);
      },
      nextLevel: () => {
        app.nextLevel();
      },
      retryLevel: () => {
        app.retryLevel();
      },
      toMap: () => {
        app.toMap();
      },
      swapAbility: () => {
        app.swapAbility();
        hudDirty = true;
      },
      fire: () => {
        onIntent({ t: 'Fire' });
      },
      buyAbility: () => {
        app.buyAbility();
        hudDirty = true;
        drawNow();
      },
      continueRun: () => {
        app.continueRun();
      },
      rewind: () => {
        app.rewind();
        hudDirty = true;
        drawNow();
      },
      claimDaily: () => {
        void app.claimDaily();
      },
      buyProduct: (id) => {
        if (isStoreProduct(id)) void app.buyProduct(id);
      },
      restorePurchases: () => {
        void app.restorePurchases();
      },
      redeemCode: () => {
        void app.redeemCode();
      },
      showGameCenter: (view) => {
        app.showGameCenter(view);
      },
      watchAd: () => {
        void app.watchAd();
      },
      setDifficulty: (d) => {
        // A light tick as the switch changes, also as a drag passes each option (UI-40).
        if (d !== store.get().settings.difficulty) haptics.play('light', performance.now());
        app.updateSettings({ difficulty: d });
      },
      ability: () => {
        app.session?.input.handle({ t: 'Ability' });
        hudDirty = true;
        drawNow();
      },
      resume: () => {
        app.resumeRun();
      },
      openSettings: () => {
        app.openSettings();
      },
      closeSettings: () => {
        app.closeSettings();
      },
      pause: () => {
        app.pause();
      },
      resumeGame: () => {
        app.resume();
      },
      restart: () => {
        app.restart();
      },
      quit: () => {
        app.quit();
      },
      playAgain: () => {
        app.playAgain();
      },
      home: () => {
        app.home();
      },
      updateSettings: (p) => {
        // Picking a new menu track gets a firm tick, like dropping a record (GDD §14.6).
        if (p.menuTrack !== undefined && p.menuTrack !== store.get().settings.menuTrack)
          haptics.play('medium', performance.now());
        app.updateSettings(p);
        if (p.reducedMotion !== undefined) renderer.setReducedMotion(p.reducedMotion);
      },
      openShop: () => {
        app.openShop();
      },
      closeShop: () => {
        app.closeShop();
      },
      buy: (id) => {
        app.buy(id);
      },
      equip: (id) => {
        app.equip(id);
      },
      exportCode: () => app.exportCode(),
      importCode: (code) => app.importCode(code),
      resetProgress: () => {
        app.resetProgress();
      },
      finishTour: (which) => {
        app.finishTour(which);
      },
      replayTour: () => {
        app.replayTour();
      },
      turbo: () => {
        app.session?.input.handle({ t: 'Turbo' });
        hudDirty = true;
      },
      recall: () => {
        app.session?.input.handle({ t: 'Recall' });
        hudDirty = true;
      },
    },
  };
  // Menu loops run on the boot intro's clock, so Home takes over its orbits in phase (UI-63).
  // Home renders under the intro, so waiting a frame for the intro's loops to start costs nothing.
  setEpoch(await introEpoch(document));
  render(<App model={model} />, uiEl);

  app.subscribe(() => {
    const h: Handed = store.get().settings.leftHanded ? 'left' : 'right';
    if (h !== handed) {
      handed = h;
      relayout();
    }
  });
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', relayout);
  // The native WKWebView reports env(safe-area-inset-*) after first layout and fires no resize
  // event (TestFlight build 1 drew the HUD under the status bar), so watch the probe itself.
  const sizes = new ResizeObserver(relayout);
  sizes.observe(probe, { box: 'border-box' });
  // The app root too: rotations and iPad window resizes can land without a usable `resize` event
  // (E2E-19 on CI Chrome kept the portrait layout after a viewport change).
  sizes.observe(root);
  relayout();
  app.boot();
  // Game Center's banner or sign-in sheet only once Home shows, never over the boot (GC-04).
  void handOverIntro(
    allowOverrides && params.get('intro') === 'off',
    store.get().settings.reducedMotion,
  )
    .catch(() => undefined)
    .then(() => app.startGameCenter());
  store.onPersistFailure(() => {
    log('error: save write failed twice in a row');
    app.showToast("Progress can't be saved right now");
  });
  if (loaded.readFailed)
    app.showToast("Progress can't be loaded right now. Restart the app to try again");
  else if (loaded.recoveredFrom === 'quarantine') app.showToast('Save restored');
  else if (loaded.corrupt)
    app.showToast(
      loaded.recoveredFrom === 'backup' ? 'Save restored from backup' : 'Save data was reset',
    );

  return {
    app,
    layout: () => L,
    toClient: (p) => {
      const o = root.getBoundingClientRect();
      return {
        x: o.left + L.boardRect.x + p.x * L.scale,
        y: o.top + L.boardRect.y + p.y * L.scale,
      };
    },
    hash: () => (app.session ? stateHash(app.session.run) : null),
    frame: drawNow,
  };
}
