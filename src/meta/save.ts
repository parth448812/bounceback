// Save data (Tech Spec §6.3): primary → backup → defaults, debounced writes, never throws to the UI.
import type { AbilityId, Difficulty, RunSnapshot } from '../core/index';
import { DEFAULT_BALL, DEFAULT_TRAIL, cosmeticKind } from '../content/cosmetics';
import { DEFAULT_MENU_TRACK, isMenuTrack, type MenuTrackId } from '../content/menuMusic';
import { DEFAULT_THEME, isShopTheme, isThemeId, type ThemeId } from '../content/themes';
import type { Clock, Storage } from '../platform/types';
import { SAVE_VERSION, migrate } from './migrations';

export const SAVE_KEY = 'bb.save';
export const BACKUP_KEY = 'bb.save.bak';
export const SAVE_DEBOUNCE_MS = 500;
const SNAPSHOT_VERSION = 3;

export interface Settings {
  /** Sound effects on (GDD §14). */
  sound: boolean;
  music: boolean;
  /** 0..10 each. */
  sfxVolume: number;
  musicVolume: number;
  /** Menu music pick (GDD §14.6, SAV-18). */
  menuTrack: MenuTrackId;
  haptics: boolean;
  aimGuide: 'short' | 'long';
  reducedMotion: boolean;
  theme: ThemeId;
  leftHanded: boolean;
  lastAbility: AbilityId;
  /** Endless difficulty picked on Home (RULE-END-05). */
  difficulty: Difficulty;
}

export interface SaveV5 {
  version: 5;
  createdAt: string;
  updatedAt: string;
  coins: number;
  levels: Record<string, { stars: 0 | 1 | 2 | 3; bestTurns: number }>;
  highestUnlocked: number;
  /** `best` and `runs` are Easy's; Medium and Hard keep their own (RULE-END-05). */
  endless: {
    best: number;
    runs: number;
    bestMedium: number;
    runsMedium: number;
    bestHard: number;
    runsHard: number;
  };
  abilitiesUnlocked: AbilityId[];
  /** Owned ball/trail ids and bought shop themes (`theme.<id>`); the theme itself is settings.theme. */
  cosmetics: { owned: string[]; equipped: { ball: string; trail: string } };
  settings: Settings;
  /** First-time tours (GDD §10.1): true once finished or skipped. */
  onboarding: { home: boolean; game: boolean };
  activeRun: RunSnapshot | null;
}

export const DEFAULT_SFX_VOLUME = 8;
export const DEFAULT_MUSIC_VOLUME = 6;

/** Coins a new save starts with, so new players can try the Shop (RULE-META-07). */
export const STARTING_COINS = 100;

export function defaultSave(nowIso: string): SaveV5 {
  return {
    version: SAVE_VERSION,
    createdAt: nowIso,
    updatedAt: nowIso,
    coins: STARTING_COINS,
    levels: {},
    highestUnlocked: 1,
    endless: { best: 0, runs: 0, bestMedium: 0, runsMedium: 0, bestHard: 0, runsHard: 0 },
    abilitiesUnlocked: ['powerShot'],
    cosmetics: {
      owned: [DEFAULT_BALL, DEFAULT_TRAIL],
      equipped: { ball: DEFAULT_BALL, trail: DEFAULT_TRAIL },
    },
    settings: {
      sound: false,
      music: false,
      sfxVolume: DEFAULT_SFX_VOLUME,
      musicVolume: DEFAULT_MUSIC_VOLUME,
      menuTrack: DEFAULT_MENU_TRACK,
      haptics: true,
      aimGuide: 'short',
      reducedMotion: false,
      theme: DEFAULT_THEME,
      leftHanded: false,
      lastAbility: 'powerShot',
      difficulty: 'easy',
    },
    onboarding: { home: false, game: false },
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

function isLevels(x: unknown): x is SaveV5['levels'] {
  if (!isObj(x)) return false;
  for (const k of Object.keys(x)) {
    const v = x[k];
    if (!isObj(v) || ![0, 1, 2, 3].includes(v['stars'] as number) || !isNum(v['bestTurns']))
      return false;
  }
  return true;
}

/** Validate a save object of any supported version (migrating it first). */
export function validateSave(input: unknown):
  | { ok: true; value: SaveV5 }
  | {
      ok: false;
      error: 'VERSION' | 'SCHEMA';
    } {
  const m = migrate(input);
  if (!m.ok) return m;
  const x = m.value;
  const endless = x['endless'];
  const cosmetics = x['cosmetics'];
  const equipped = isObj(cosmetics) ? cosmetics['equipped'] : null;
  const abilities = x['abilitiesUnlocked'];
  const onboarding = x['onboarding'];
  const ok =
    x['version'] === SAVE_VERSION &&
    isStr(x['createdAt']) &&
    isStr(x['updatedAt']) &&
    isNum(x['coins']) &&
    isLevels(x['levels']) &&
    isNum(x['highestUnlocked']) &&
    isObj(endless) &&
    isNum(endless['best']) &&
    isNum(endless['runs']) &&
    isNum(endless['bestMedium']) &&
    isNum(endless['runsMedium']) &&
    isNum(endless['bestHard']) &&
    isNum(endless['runsHard']) &&
    Array.isArray(abilities) &&
    abilities.every((a) => ABILITIES.includes(a)) &&
    isObj(cosmetics) &&
    isStrArr(cosmetics['owned']) &&
    isObj(equipped) &&
    isStr(equipped['ball']) &&
    isStr(equipped['trail']) &&
    isSettings(x['settings']) &&
    isObj(onboarding) &&
    isBool(onboarding['home']) &&
    isBool(onboarding['game']);
  if (!ok) return { ok: false, error: 'SCHEMA' };
  const save = x as unknown as SaveV5;
  normalizeCosmetics(save);
  normalizeAudio(save.settings);
  // SAV-15: an unknown difficulty loads as Easy.
  const diff: unknown = save.settings.difficulty;
  if (diff !== 'easy' && diff !== 'medium' && diff !== 'hard') save.settings.difficulty = 'easy';
  // SAV-10/11: an unknown theme (including the pre-themes system/light/dark), or a shop theme
  // that isn't owned, falls back to the default.
  const theme: unknown = save.settings.theme;
  if (!isThemeId(theme) || (isShopTheme(theme) && !save.cosmetics.owned.includes(`theme.${theme}`)))
    save.settings.theme = DEFAULT_THEME;
  // SAV-09: an in-progress run in an unsupported snapshot format is dropped; the rest loads.
  const run: unknown = x['activeRun'];
  if (!isObj(run) || run['v'] !== SNAPSHOT_VERSION) save.activeRun = null;
  return { ok: true, value: save };
}

/** SAV-17: audio settings added without a version bump; music follows sound on older saves. */
function normalizeAudio(st: Settings): void {
  const raw = st as unknown as Record<string, unknown>;
  if (!isBool(raw['music'])) st.music = st.sound;
  const vol = (v: unknown, d: number) => (isNum(v) ? Math.min(10, Math.max(0, Math.round(v))) : d);
  st.sfxVolume = vol(raw['sfxVolume'], DEFAULT_SFX_VOLUME);
  st.musicVolume = vol(raw['musicVolume'], DEFAULT_MUSIC_VOLUME);
  // SAV-18: unknown or missing menu track loads as Orbit.
  if (!isMenuTrack(raw['menuTrack'])) st.menuTrack = DEFAULT_MENU_TRACK;
}

/** SAV-11: defaults always owned, unknown ids dropped, equipped items owned (else defaults). */
function normalizeCosmetics(save: SaveV5): void {
  const owned = [DEFAULT_BALL, DEFAULT_TRAIL];
  for (const id of save.cosmetics.owned) {
    const kind = cosmeticKind(id);
    if (kind === null || owned.includes(id)) continue;
    // Built-in themes are always owned and never stored.
    if (kind === 'theme' && !isShopTheme(id.slice(6))) continue;
    owned.push(id);
  }
  const eq = save.cosmetics.equipped;
  save.cosmetics = {
    owned,
    equipped: {
      ball: cosmeticKind(eq.ball) === 'ball' && owned.includes(eq.ball) ? eq.ball : DEFAULT_BALL,
      trail:
        cosmeticKind(eq.trail) === 'trail' && owned.includes(eq.trail) ? eq.trail : DEFAULT_TRAIL,
    },
  };
}

/** Parse and validate a stored save. Returns null when it isn't a valid (or migratable) save. */
export function parseSave(raw: string): SaveV5 | null {
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    return null;
  }
  const r = validateSave(x);
  return r.ok ? r.value : null;
}

/** RULE-META-04: a fresh save that keeps the settings (a shop theme falls back to the default). */
export function resetProgress(save: SaveV5, nowIso: string): SaveV5 {
  const fresh = defaultSave(nowIso);
  fresh.settings = { ...save.settings };
  fresh.onboarding = { ...save.onboarding };
  if (isShopTheme(fresh.settings.theme)) fresh.settings.theme = DEFAULT_THEME;
  return fresh;
}

// ---- load -------------------------------------------------------------------------------------

export interface LoadResult {
  save: SaveV5;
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
  private save: SaveV5;
  private dirty = false;
  private timer: unknown = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly storage: Storage,
    private readonly clock: Clock,
    initial: SaveV5,
  ) {
    this.save = initial;
  }

  get(): SaveV5 {
    return this.save;
  }

  /** Mutate the save; persisted 500 ms after the last change (or on flush). */
  update(fn: (s: SaveV5) => void): void {
    fn(this.save);
    this.dirty = true;
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = this.clock.setTimeout(() => {
      this.timer = null;
      void this.write();
    }, SAVE_DEBOUNCE_MS);
  }

  /** Swap in a whole new save (import, reset) and write it now; the old primary becomes `.bak`. */
  replace(next: SaveV5): Promise<void> {
    this.save = next;
    this.dirty = true;
    return this.flush();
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
