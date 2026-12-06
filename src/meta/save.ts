// Save data (Tech Spec §6.3): primary → backup → defaults, debounced writes, never throws to the UI.
import type { AbilityId, RunSnapshot } from '../core/index';
import { DEFAULT_THEME, isThemeId, type ThemeId } from '../content/themes';
import type { Clock, Storage } from '../platform/types';

export const SAVE_KEY = 'bb.save';
export const BACKUP_KEY = 'bb.save.bak';
export const SAVE_DEBOUNCE_MS = 500;
const SNAPSHOT_VERSION = 2;

export interface Settings {
  sound: boolean;
  haptics: boolean;
  aimGuide: 'short' | 'long';
  reducedMotion: boolean;
  theme: ThemeId;
  leftHanded: boolean;
  lastAbility: AbilityId;
}

export interface SaveV1 {
  version: 1;
  createdAt: string;
  updatedAt: string;
  coins: number;
  levels: Record<string, { stars: 0 | 1 | 2 | 3; bestTurns: number }>;
  highestUnlocked: number;
  endless: { best: number; runs: number };
  abilitiesUnlocked: AbilityId[];
  cosmetics: { owned: string[]; equipped: { ball: string; trail: string; theme: string } };
  settings: Settings;
  activeRun: RunSnapshot | null;
}

export function defaultSave(nowIso: string): SaveV1 {
  return {
    version: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
    coins: 0,
    levels: {},
    highestUnlocked: 1,
    endless: { best: 0, runs: 0 },
    abilitiesUnlocked: ['powerShot'],
    cosmetics: {
      owned: ['ball.default', 'trail.none', 'theme.default'],
      equipped: { ball: 'ball.default', trail: 'trail.none', theme: 'theme.default' },
    },
    settings: {
      sound: false,
      haptics: true,
      aimGuide: 'short',
      reducedMotion: false,
      theme: DEFAULT_THEME,
      leftHanded: false,
      lastAbility: 'powerShot',
    },
    activeRun: null,
  };
}

// ---- validation -------------------------------------------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every(isStr);
const ABILITIES: readonly unknown[] = ['powerShot', 'shockwave', 'pierce'];

function isSettings(x: unknown): x is Settings {
  return (
    isObj(x) &&
    isBool(x['sound']) &&
    isBool(x['haptics']) &&
    (x['aimGuide'] === 'short' || x['aimGuide'] === 'long') &&
    isBool(x['reducedMotion']) &&
    isBool(x['leftHanded']) &&
    ABILITIES.includes(x['lastAbility'])
  );
}

function isLevels(x: unknown): x is SaveV1['levels'] {
  if (!isObj(x)) return false;
  for (const k of Object.keys(x)) {
    const v = x[k];
    if (!isObj(v) || ![0, 1, 2, 3].includes(v['stars'] as number) || !isNum(v['bestTurns']))
      return false;
  }
  return true;
}

/** Parse and validate a stored save. Returns null when it isn't a valid SaveV1. */
export function parseSave(raw: string): SaveV1 | null {
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(x) || x['version'] !== 1) return null;
  const endless = x['endless'];
  const cosmetics = x['cosmetics'];
  const equipped = isObj(cosmetics) ? cosmetics['equipped'] : null;
  const abilities = x['abilitiesUnlocked'];
  const ok =
    isStr(x['createdAt']) &&
    isStr(x['updatedAt']) &&
    isNum(x['coins']) &&
    isLevels(x['levels']) &&
    isNum(x['highestUnlocked']) &&
    isObj(endless) &&
    isNum(endless['best']) &&
    isNum(endless['runs']) &&
    Array.isArray(abilities) &&
    abilities.every((a) => ABILITIES.includes(a)) &&
    isObj(cosmetics) &&
    isStrArr(cosmetics['owned']) &&
    isObj(equipped) &&
    isStr(equipped['ball']) &&
    isStr(equipped['trail']) &&
    isStr(equipped['theme']) &&
    isSettings(x['settings']);
  if (!ok) return null;
  const save = x as unknown as SaveV1;
  // SAV-10: an unknown theme (including the pre-themes system/light/dark) falls back to the default.
  if (!isThemeId(save.settings.theme)) save.settings.theme = DEFAULT_THEME;
  // SAV-09: an in-progress run in an unsupported snapshot format is dropped; the rest loads.
  const run: unknown = x['activeRun'];
  if (!isObj(run) || run['v'] !== SNAPSHOT_VERSION) save.activeRun = null;
  return save;
}

// ---- load -------------------------------------------------------------------------------------

export interface LoadResult {
  save: SaveV1;
  recoveredFrom: 'primary' | 'backup' | 'defaults';
  /** True when a stored save existed but couldn't be read (show a toast once). */
  corrupt: boolean;
}

async function read(storage: Storage, key: string): Promise<string | null> {
  try {
    return await storage.get(key);
  } catch {
    return null;
  }
}

export async function loadSave(storage: Storage, clock: Clock): Promise<LoadResult> {
  let corrupt = false;
  for (const [key, from] of [
    [SAVE_KEY, 'primary'],
    [BACKUP_KEY, 'backup'],
  ] as const) {
    const raw = await read(storage, key);
    if (raw === null) continue;
    const save = parseSave(raw);
    if (save) return { save, recoveredFrom: from, corrupt };
    corrupt = true;
  }
  return { save: defaultSave(isoNow(clock)), recoveredFrom: 'defaults', corrupt };
}

function isoNow(clock: Clock): string {
  return new Date(clock.now()).toISOString();
}

// ---- store ------------------------------------------------------------------------------------

/** In-memory save with debounced persistence (SAV-06, SAV-08). */
export class SaveStore {
  private save: SaveV1;
  private dirty = false;
  private timer: unknown = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly storage: Storage,
    private readonly clock: Clock,
    initial: SaveV1,
  ) {
    this.save = initial;
  }

  get(): SaveV1 {
    return this.save;
  }

  /** Mutate the save; persisted 500 ms after the last change (or on flush). */
  update(fn: (s: SaveV1) => void): void {
    fn(this.save);
    this.dirty = true;
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = this.clock.setTimeout(() => {
      this.timer = null;
      void this.write();
    }, SAVE_DEBOUNCE_MS);
  }

  /** Write now (backgrounding, quitting). No-op when nothing changed. */
  flush(): Promise<void> {
    if (this.timer !== null) {
      this.clock.clearTimeout(this.timer);
      this.timer = null;
    }
    return this.write();
  }

  /** Resolves when any in-progress write finished. */
  idle(): Promise<void> {
    return this.writing;
  }

  private write(): Promise<void> {
    if (!this.dirty) return this.writing;
    this.dirty = false;
    this.save.updatedAt = isoNow(this.clock);
    const json = JSON.stringify(this.save);
    const prev = this.writing;
    // Writes are chained so the backup copy and the primary never interleave.
    this.writing = prev.then(async () => {
      try {
        const old = await this.storage.get(SAVE_KEY);
        if (old !== null) await this.storage.set(BACKUP_KEY, old);
        await this.storage.set(SAVE_KEY, json);
      } catch {
        this.dirty = true; // retry on the next change or flush
      }
    });
    return this.writing;
  }
}
