// App state machine (Tech Spec §7.4): typed transition table; illegal moves throw in dev, are
// ignored and logged in prod.
export const SCREENS = [
  'BOOT',
  'HOME',
  'LEVEL_MAP',
  'PRE_RUN',
  'GAME',
  'PAUSED',
  'RESULTS',
  'SHOP',
  'SETTINGS',
] as const;
export type Screen = (typeof SCREENS)[number];

export const TRANSITIONS: Readonly<Record<Screen, readonly Screen[]>> = {
  BOOT: ['HOME'],
  HOME: ['LEVEL_MAP', 'PRE_RUN', 'GAME', 'SHOP', 'SETTINGS'],
  LEVEL_MAP: ['HOME', 'PRE_RUN', 'GAME'],
  PRE_RUN: ['GAME', 'HOME', 'LEVEL_MAP'],
  GAME: ['PAUSED', 'RESULTS'],
  PAUSED: ['GAME', 'HOME', 'SETTINGS'],
  RESULTS: ['GAME', 'HOME', 'LEVEL_MAP'],
  SHOP: ['HOME'],
  SETTINGS: ['HOME', 'PAUSED'],
};

type Listener = (to: Screen, from: Screen) => void;

export class Fsm {
  state: Screen = 'BOOT';
  private listeners: Listener[] = [];
  private readonly dev: boolean;
  private readonly log: (msg: string) => void;

  constructor(o: { dev: boolean; log?: (msg: string) => void }) {
    this.dev = o.dev;
    this.log = o.log ?? (() => undefined);
  }

  can(to: Screen): boolean {
    return TRANSITIONS[this.state].includes(to);
  }

  go(to: Screen): boolean {
    const from = this.state;
    if (!this.can(to)) {
      const msg = `illegal transition ${from} → ${to}`;
      if (this.dev) throw new Error(msg);
      this.log(msg);
      return false;
    }
    this.state = to;
    for (const l of this.listeners) l(to, from);
    return true;
  }

  subscribe(l: Listener): () => void {
    this.listeners.push(l);
    return () => {
      this.listeners = this.listeners.filter((x) => x !== l);
    };
  }
}
