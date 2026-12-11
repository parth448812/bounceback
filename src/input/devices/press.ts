// iOS WebKit only applies :active to touched buttons once a touchstart listener exists, so the
// press-and-spring button feedback (GDD §10.1, UI-25) needs one. It is a no-op: it reads nothing,
// and all input still flows through intents (ADR 0008).
export interface ListenerTarget {
  addEventListener(type: string, fn: () => void, opts: { passive: boolean }): void;
}

const noop = (): void => undefined;

export function enableActiveStates(doc: ListenerTarget): void {
  doc.addEventListener('touchstart', noop, { passive: true });
}

export interface GestureTarget extends ListenerTarget {
  removeEventListener(type: string, fn: () => void): void;
}

const GESTURES = ['pointerdown', 'touchend', 'keydown'] as const;

/**
 * Web Audio may only start inside a user gesture (iOS WebKit), so the audio context is unlocked
 * on the first press or key. Like enableActiveStates it reads nothing from the event (ADR 0008).
 */
export function onFirstGesture(doc: GestureTarget, cb: () => void): void {
  const fire = (): void => {
    for (const t of GESTURES) doc.removeEventListener(t, fire);
    cb();
  };
  for (const t of GESTURES) doc.addEventListener(t, fire, { passive: true });
}

export interface ActivateTarget {
  addEventListener(type: 'click', fn: () => void): void;
}

/**
 * A plain-DOM button outside the Preact UI (the error banner and boot failure screen, ERR-02/03):
 * run `cb` when it is activated (tap, click, Enter or Space). Reads nothing from the event.
 */
export function onActivate(el: ActivateTarget, cb: () => void): void {
  el.addEventListener('click', () => {
    cb();
  });
}

/**
 * Every press or key (INP-18): bootstrap re-unlocks audio on each one, so a context that iOS
 * interrupted (another app took the audio) comes back on the next tap. Reads nothing (ADR 0008).
 */
export function onGesture(doc: ListenerTarget, cb: () => void): void {
  const fire = (): void => {
    cb();
  };
  for (const t of GESTURES) doc.addEventListener(t, fire, { passive: true });
}
