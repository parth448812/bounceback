// Keyboard / D-pad / TV remote device → intents (Tech Spec §7.3, GDD §10.3).
import {
  AIM_STEP_FAST,
  HOLD_TO_RECALL_MS,
  KEY_REPEAT_EVERY_MS,
  KEY_REPEAT_FIRST_MS,
  type Intent,
  type IntentSink,
  type ModeSource,
  type NavDir,
  type Timers,
} from '../intents';

const ARROWS: Readonly<Record<string, NavDir>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
const SELECT = new Set(['Enter', ' ', 'Select', 'NumpadEnter']);
const BACK = new Set(['Escape', 'GoBack', 'BrowserBack', 'Backspace']);
/** Keys that still mean Back while typing in a text field (Backspace deletes there). */
const BACK_IN_FIELD = new Set(['Escape', 'GoBack', 'BrowserBack']);

/** Inputs that take no typing: arrows on them are ours (Nav, aim), as on buttons (INP-16). */
const NOT_TYPED = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color']);

function isTextField(t: EventTarget | null): boolean {
  if (typeof Element === 'undefined' || !(t instanceof Element)) return false;
  const field = t.closest('input, textarea, select');
  if (field) return !(field instanceof HTMLInputElement && NOT_TYPED.has(field.type));
  const ce = t.closest('[contenteditable]');
  return ce !== null && ce.getAttribute('contenteditable') !== 'false';
}
const DELTA: Readonly<Record<NavDir, [number, number]>> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

interface Held {
  timer: unknown;
  heldMs: number;
}

export class KeysDevice {
  private held = new Map<string, Held>();

  constructor(
    private readonly ctx: ModeSource,
    private readonly emit: IntentSink,
    private readonly timers: Timers,
  ) {}

  /** Returns true when the key is ours (the caller then prevents the browser default). */
  keyDown(key: string, browserRepeat = false): boolean {
    const mode = this.ctx.mode();
    const dir = ARROWS[key];
    const isSelect = SELECT.has(key);
    const isBack = BACK.has(key);
    if (!dir && !isSelect && !isBack) return false;
    if (browserRepeat || this.held.has(key)) return true; // we run our own repeat

    if (isBack) {
      this.emit({ t: mode === 'resolving' ? 'Pause' : 'Back' });
      return true;
    }
    if (isSelect) {
      const map: Record<typeof mode, Intent> = {
        aim: { t: 'Fire' },
        place: { t: 'Place' },
        resolving: { t: 'Turbo' },
        menu: { t: 'Select' },
      };
      this.emit(map[mode]);
      return true;
    }
    if (!dir) return true;
    switch (mode) {
      case 'menu':
        this.repeating(key, () => ({ t: 'Nav', dir }));
        return true;
      case 'place': {
        const [dx, dy] = DELTA[dir];
        this.repeating(key, () => ({ t: 'CursorMove', dx, dy }));
        return true;
      }
      case 'aim':
        if (dir === 'up') this.emit({ t: 'PlaceMode', on: true });
        else if (dir === 'left' || dir === 'right') {
          const sign = dir === 'left' ? 1 : -1;
          this.repeating(key, (held) => ({
            t: 'AimStep',
            n: sign * (held > KEY_REPEAT_FIRST_MS ? AIM_STEP_FAST : 1),
          }));
        }
        return true;
      case 'resolving':
        if (dir === 'down') {
          const h: Held = {
            heldMs: 0,
            timer: this.timers.setTimeout(() => {
              this.held.delete(key);
              this.emit({ t: 'Recall' });
            }, HOLD_TO_RECALL_MS),
          };
          this.held.set(key, h);
        }
        return true;
    }
  }

  keyUp(key: string): void {
    const h = this.held.get(key);
    if (!h) return;
    this.timers.clearTimeout(h.timer);
    this.held.delete(key);
  }

  /** Release everything (blur, screen change). */
  releaseAll(): void {
    for (const k of [...this.held.keys()]) this.keyUp(k);
  }

  attach(target: Window): () => void {
    const onDown = (e: KeyboardEvent) => {
      // A text field keeps its keys (INP-15); Escape still leaves the page.
      if (isTextField(e.target) && !BACK_IN_FIELD.has(e.key)) return;
      if (this.keyDown(e.key, e.repeat)) e.preventDefault();
    };
    const onUp = (e: KeyboardEvent) => {
      this.keyUp(e.key);
    };
    const onBlur = () => {
      this.releaseAll();
    };
    target.addEventListener('keydown', onDown);
    target.addEventListener('keyup', onUp);
    target.addEventListener('blur', onBlur);
    return () => {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
    };
  }

  /** Emit now, then repeat at 400 ms and every 60 ms while held. */
  private repeating(key: string, make: (heldMs: number) => Intent): void {
    const h: Held = { heldMs: 0, timer: null };
    this.held.set(key, h);
    this.emit(make(0));
    const tick = (delay: number) => {
      h.timer = this.timers.setTimeout(() => {
        h.heldMs += delay;
        this.emit(make(h.heldMs));
        tick(KEY_REPEAT_EVERY_MS);
      }, delay);
    };
    tick(KEY_REPEAT_FIRST_MS);
  }
}
