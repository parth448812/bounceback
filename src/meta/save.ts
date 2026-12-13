// Save data (Tech Spec §6.3): primary → backup → defaults, debounced writes, never throws to the UI.
// A save that can't be read is quarantined, never rotated away; device loads salvage per field.
import {
  MAX_REWINDS,
  type AbilityId,
  type Difficulty,
  type Placement,
  type RunSnapshot,
  type Vec2,
} from '../core/index';
import { DEFAULT_BALL, DEFAULT_TRAIL, cosmeticKind, isSupporterItem } from '../content/cosmetics';
import { DEFAULT_MENU_TRACK, isMenuTrack, type MenuTrackId } from '../content/menuMusic';
import { LEVEL_COUNT } from '../content/levels/index';
import {
  DEFAULT_THEME,
  isShopTheme,
  isSupporterTheme,
  isThemeId,
  type ThemeId,
} from '../content/themes';
import type { Clock, Storage } from '../platform/types';
import { SAVE_VERSION, migrate } from './migrations';

export const SAVE_KEY = 'bb.save';
export const BACKUP_KEY = 'bb.save.bak';
/** Where a stored save this build couldn't read is kept (SAV-22). */
export const QUARANTINE_KEY = 'bb.save.unreadable';
/** Largest coin count or Endless stat a save holds (load clamps to it, import refuses more). */
export const MAX_SAVE_COUNT = 999_999_999;
const MAX_TURNS = 9_999;
export const SAVE_DEBOUNCE_MS = 500;
const SNAPSHOT_VERSION = 3;

export interface Settings {
  /** Sound effects on (GDD §14). */
  sound: boolean;
  music: boolean;
  /** 0..10 each. */
  sfxVolume: number;
  musicVolume: number;
  /** Music pick, played on every screen (GDD §14, SAV-18). */
  menuTrack: MenuTrackId;
  haptics: boolean;
  aimGuide: 'short' | 'long';
  reducedMotion: boolean;
  theme: ThemeId;
  leftHanded: boolean;
  lastAbility: AbilityId;
  /** Endless difficulty picked on Home (RULE-END-05). */
  difficulty: Difficulty;
  /** Menu text size (GDD §10.1, SAV-27): the iPhone's Text Size wins when it is bigger. */
  textSize: TextSize;
}

export type TextSize = 'standard' | 'large' | 'larger';
const TEXT_SIZES: readonly TextSize[] = ['standard', 'large', 'larger'];

/**
 * The move fired this turn (GDD RULE-TURN-07): `activeRun` is then the snapshot taken just before
 * Fire, and Resume replays this move to the end of the turn. Never exported.
 */
export interface FiredMove {
  placement: Placement | null;
  dir: Vec2;
  /** `turnTick` at which the player recalled, if they did. */
  recallTick: number | null;
}

/** The last shot of the active run: the snapshot just before Fire and the move fired. */
export interface RewindPoint {
  snap: RunSnapshot;
  move: FiredMove;
}

/** Paid rewinds of the active run (GDD RULE-TURN-08, RWD-06); never exported. */
export interface RewindState {
  /** Rewinds paid this run, 0..MAX_REWINDS. */
  used: number;
  /** What a rewind goes back to, or null (first turn, right after a rewind or a Continue). */
  point: RewindPoint | null;
}

/** An Endless loss already recorded for the active (continued) run (RULE-END-06). */
export interface RecordedLoss {
  score: number;
  collected: number;
}

/** In-app purchases on this device (GDD RULE-META-07..09, RULE-META-18). */
export interface PurchaseState {
  /** Last MAX_TX_IDS transaction ids granted. */
  granted: string[];
  /** Last MAX_TX_IDS transaction ids taken back (refunds). */
  revoked: string[];
  /** Supporter owned (from a purchase or the store's entitlements). */
  supporter: boolean;
  /** Supporter's 1,000 coins were paid on this device (once; cleared by a refund). */
  supporterGranted: boolean;
}

/** Played bests per difficulty for Game Center and the one-time sign-in bonus (RULE-META-13/16). */
export interface GameCenterState {
  easy: number;
  medium: number;
  hard: number;
  signInBonus: boolean;
}

export interface SaveV6 {
  version: 6;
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
  /** Added without a version bump (SAV-26); both stay on the device and need an `activeRun`. */
  activeMove: FiredMove | null;
  activeRecorded: RecordedLoss | null;
  activeRewind: RewindState | null;
  // ---- save v6 (M8): device fields, never exported (Tech Spec §6.3) ----
  purchases: PurchaseState;
  /** Daily streak (RULE-META-10): last claimed day 1..7 (0 = never) and its local date. */
  daily: { day: number; last: string | null };
  /** Stored free power-ups, 0..MAX_FREE_ABILITIES. */
  freeAbilities: number;
  gameCenter: GameCenterState;
  /** Achievement ids already paid in coins (RULE-META-15). */
  achievementsPaid: string[];
}

/** Stored free power-ups cap (RULE-META-10). */
export const MAX_FREE_ABILITIES = 3;
/** Transaction ids a save remembers per list (RULE-META-07). */
export const MAX_TX_IDS = 50;

/** The achievement ids of GDD §13 (save salvage keeps only these). */
export const ACHIEVEMENT_IDS: readonly string[] = [
  'bb.ach.levels.1',
  'bb.ach.levels.24',
  'bb.ach.levels.100',
  'bb.ach.levels.250',
  'bb.ach.levels.500',
  'bb.ach.stars.300',
  'bb.ach.stars.1500',
  'bb.ach.endless.50',
  'bb.ach.endless.100',
  'bb.ach.hard.150',
];

export const DEFAULT_SFX_VOLUME = 8;
export const DEFAULT_MUSIC_VOLUME = 6;

/** Coins a new save starts with, so new players can try the Shop (RULE-META-07). */
export const STARTING_COINS = 100;

export function defaultSave(nowIso: string): SaveV6 {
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
      textSize: 'standard',
    },
    onboarding: { home: false, game: false },
    activeRun: null,
    activeMove: null,
    activeRecorded: null,
    activeRewind: null,
    purchases: { granted: [], revoked: [], supporter: false, supporterGranted: false },
    daily: { day: 0, last: null },
    freeAbilities: 0,
    gameCenter: { easy: 0, medium: 0, hard: 0, signInBonus: false },
    achievementsPaid: [],
  };
}

// ---- validation -------------------------------------------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every(isStr);
/** Every ability in game order (SAV-20). */
const ABILITIES: readonly AbilityId[] = ['powerShot', 'shockwave', 'pierce'];
const isAbility = (x: unknown): x is AbilityId => ABILITIES.includes(x as AbilityId);
const ENDLESS_KEYS = ['best', 'runs', 'bestMedium', 'runsMedium', 'bestHard', 'runsHard'] as const;

/** An integer in lo..hi, or `d` when `v` isn't a number (SAV-20). */
const clampInt = (v: unknown, lo: number, hi: number, d: number): number =>
  isNum(v) ? Math.min(hi, Math.max(lo, Math.trunc(v))) : d;

function isSettings(x: unknown): x is Settings {
  return (
    isObj(x) &&
    isBool(x['sound']) &&
    isBool(x['haptics']) &&
    (x['aimGuide'] === 'short' || x['aimGuide'] === 'long') &&
    isBool(x['reducedMotion']) &&
    isBool(x['leftHanded']) &&
    isAbility(x['lastAbility'])
  );
}

function isLevels(x: unknown): x is SaveV6['levels'] {
  if (!isObj(x)) return false;
  for (const k of Object.keys(x)) {
    const v = x[k];
    if (!isObj(v) || ![0, 1, 2, 3].includes(v['stars'] as number) || !isNum(v['bestTurns']))
      return false;
  }
  return true;
}

/**
 * Every field present with the right type (no salvage). Import requires this: a damaged code is
 * refused, not repaired (Tech Spec §6.3 import limits). `x` is an already migrated save.
 */
export function isCompleteSave(x: Obj): boolean {
  const endless = x['endless'];
  const cosmetics = x['cosmetics'];
  const equipped = isObj(cosmetics) ? cosmetics['equipped'] : null;
  const abilities = x['abilitiesUnlocked'];
  const onboarding = x['onboarding'];
  return (
    x['version'] === SAVE_VERSION &&
    isStr(x['createdAt']) &&
    isStr(x['updatedAt']) &&
    isNum(x['coins']) &&
    isLevels(x['levels']) &&
    isNum(x['highestUnlocked']) &&
    isObj(endless) &&
    ENDLESS_KEYS.every((k) => isNum(endless[k])) &&
    Array.isArray(abilities) &&
    abilities.every(isAbility) &&
    isObj(cosmetics) &&
    isStrArr(cosmetics['owned']) &&
    isObj(equipped) &&
    isStr(equipped['ball']) &&
    isStr(equipped['trail']) &&
    isSettings(x['settings']) &&
    isObj(onboarding) &&
    isBool(onboarding['home']) &&
    isBool(onboarding['game'])
  );
}

/**
 * Validate a save object of any supported version (migrating it first). Only unreadable
 * `version`, `coins`, `levels` or `highestUnlocked` fail; every other field is salvaged on its own
 * and every number clamped to what the game writes (SAV-20, SAV-21).
 */
export function validateSave(input: unknown):
  | { ok: true; value: SaveV6 }
  | {
      ok: false;
      error: 'VERSION' | 'SCHEMA';
    } {
  const m = migrate(input);
  if (!m.ok) return m;
  const x = m.value;
  const levels = x['levels'];
  if (
    x['version'] !== SAVE_VERSION ||
    !isNum(x['coins']) ||
    !isObj(levels) ||
    !isNum(x['highestUnlocked'])
  )
    return { ok: false, error: 'SCHEMA' };
  const created = x['createdAt'];
  const updated = x['updatedAt'];
  const epoch = new Date(0).toISOString();
  const endless = isObj(x['endless']) ? x['endless'] : {};
  const save: SaveV6 = {
    version: SAVE_VERSION,
    createdAt: isStr(created) ? created : isStr(updated) ? updated : epoch,
    updatedAt: isStr(updated) ? updated : isStr(created) ? created : epoch,
    coins: clampInt(x['coins'], 0, MAX_SAVE_COUNT, 0),
    levels: salvageLevels(levels),
    highestUnlocked: clampInt(x['highestUnlocked'], 1, LEVEL_COUNT, 1),
    endless: {
      best: clampInt(endless['best'], 0, MAX_SAVE_COUNT, 0),
      runs: clampInt(endless['runs'], 0, MAX_SAVE_COUNT, 0),
      bestMedium: clampInt(endless['bestMedium'], 0, MAX_SAVE_COUNT, 0),
      runsMedium: clampInt(endless['runsMedium'], 0, MAX_SAVE_COUNT, 0),
      bestHard: clampInt(endless['bestHard'], 0, MAX_SAVE_COUNT, 0),
      runsHard: clampInt(endless['runsHard'], 0, MAX_SAVE_COUNT, 0),
    },
    abilitiesUnlocked: salvageAbilities(x['abilitiesUnlocked']),
    cosmetics: salvageCosmetics(x['cosmetics']),
    settings: salvageSettings(x['settings']),
    onboarding: salvageOnboarding(x['onboarding']),
    activeRun: null,
    activeMove: null,
    activeRecorded: null,
    activeRewind: null,
    purchases: salvagePurchases(x['purchases']),
    daily: salvageDaily(x['daily']),
    freeAbilities: clampInt(x['freeAbilities'], 0, MAX_FREE_ABILITIES, 0),
    gameCenter: salvageGameCenter(x['gameCenter']),
    achievementsPaid: ACHIEVEMENT_IDS.filter(
      (id) => Array.isArray(x['achievementsPaid']) && x['achievementsPaid'].includes(id),
    ),
  };
  normalizeCosmetics(save);
  // SAV-10/11: an unknown theme (including the pre-themes system/light/dark), a shop theme that
  // isn't owned, or the Supporter theme without Supporter (IAP-03), falls back to the default.
  const theme: unknown = save.settings.theme;
  if (
    !isThemeId(theme) ||
    (isShopTheme(theme) && !save.cosmetics.owned.includes(`theme.${theme}`)) ||
    (isSupporterTheme(theme) && !save.purchases.supporter)
  )
    save.settings.theme = DEFAULT_THEME;
  // ---- activeRun and the fields attached to it ----
  // SAV-09: an in-progress run in an unsupported snapshot format is dropped; the rest loads.
  const run: unknown = x['activeRun'];
  if (isObj(run) && run['v'] === SNAPSHOT_VERSION) save.activeRun = run as unknown as RunSnapshot;
  normalizeRunExtras(save, x);
  return { ok: true, value: save };
}

const isCell = (c: unknown): boolean => isObj(c) && isNum(c['row']) && isNum(c['col']);

function isFiredMove(m: unknown): m is FiredMove {
  if (!isObj(m)) return false;
  const dir = m['dir'];
  const p = m['placement'];
  const tick = m['recallTick'];
  return (
    isObj(dir) &&
    isNum(dir['x']) &&
    isNum(dir['y']) &&
    (p === null ||
      (isObj(p) &&
        isStr(p['type']) &&
        (p['type'] === 'portal' ? isCell(p['entry']) && isCell(p['exit']) : isCell(p['at'])))) &&
    (tick === null || (isNum(tick) && tick >= 0 && Number.isInteger(tick)))
  );
}

function isRecordedLoss(r: unknown): r is RecordedLoss {
  return (
    isObj(r) && isNum(r['score']) && r['score'] >= 0 && isNum(r['collected']) && r['collected'] >= 0
  );
}

/** SAV-26: the fired move and recorded loss load only when well formed and a run is active. */
function normalizeRunExtras(save: SaveV6, x: Record<string, unknown>): void {
  const live = save.activeRun !== null;
  const move = x['activeMove'];
  const rec = x['activeRecorded'];
  save.activeMove = live && isFiredMove(move) ? move : null;
  save.activeRecorded =
    live && isRecordedLoss(rec) ? { score: rec.score, collected: rec.collected } : null;
  save.activeRewind = live ? rewindState(x['activeRewind']) : null;
}

/** RWD-06: `used` must be a count up to MAX_REWINDS; a malformed `point` alone becomes null. */
function rewindState(r: unknown): RewindState | null {
  if (!isObj(r)) return null;
  const used = r['used'];
  if (!isNum(used) || !Number.isInteger(used) || used < 0 || used > MAX_REWINDS) return null;
  const p = r['point'];
  const point =
    isObj(p) && isObj(p['snap']) && p['snap']['v'] === SNAPSHOT_VERSION && isFiredMove(p['move'])
      ? { snap: p['snap'] as unknown as RunSnapshot, move: p['move'] }
      : null;
  return { used, point };
}

const txIds = (x: unknown): string[] =>
  Array.isArray(x)
    ? x.filter((id): id is string => isStr(id) && id.length <= 64).slice(-MAX_TX_IDS)
    : [];

/** SAV-21 (v6): each purchase field on its own. */
function salvagePurchases(x: unknown): PurchaseState {
  const p = isObj(x) ? x : {};
  const supporter = p['supporter'] === true;
  return {
    granted: txIds(p['granted']),
    revoked: txIds(p['revoked']),
    supporter,
    supporterGranted: supporter && p['supporterGranted'] === true,
  };
}

/** SAV-21 (v6): a damaged streak starts again at day 1. */
function salvageDaily(x: unknown): SaveV6['daily'] {
  const d = isObj(x) ? x : {};
  const day = d['day'];
  const last = d['last'];
  const ok =
    isNum(day) &&
    Number.isInteger(day) &&
    day >= 1 &&
    day <= 7 &&
    isStr(last) &&
    /^\d{4}-\d{2}-\d{2}$/.test(last);
  return ok ? { day, last } : { day: 0, last: null };
}

function salvageGameCenter(x: unknown): GameCenterState {
  const g = isObj(x) ? x : {};
  return {
    easy: clampInt(g['easy'], 0, MAX_SAVE_COUNT, 0),
    medium: clampInt(g['medium'], 0, MAX_SAVE_COUNT, 0),
    hard: clampInt(g['hard'], 0, MAX_SAVE_COUNT, 0),
    signInBonus: g['signInBonus'] === true,
  };
}

/** Canonical ids 1..LEVEL_COUNT with numeric stars and turns; the rest is dropped (SAV-20). */
function salvageLevels(x: Obj): SaveV6['levels'] {
  const out: SaveV6['levels'] = {};
  for (const k of Object.keys(x)) {
    const v = x[k];
    if (!/^[1-9]\d{0,5}$/.test(k) || Number(k) > LEVEL_COUNT) continue;
    if (!isObj(v) || !isNum(v['stars']) || !isNum(v['bestTurns'])) continue;
    out[k] = {
      stars: clampInt(v['stars'], 0, 3, 0) as 0 | 1 | 2 | 3,
      bestTurns: clampInt(v['bestTurns'], 1, MAX_TURNS, 1),
    };
  }
  return out;
}

/** Known abilities once each, in game order; Power Shot when none are left (SAV-20). */
function salvageAbilities(x: unknown): AbilityId[] {
  const list: unknown[] = Array.isArray(x) ? x : [];
  const out = ABILITIES.filter((a) => list.includes(a));
  return out.length > 0 ? out : ['powerShot'];
}

function salvageCosmetics(x: unknown): SaveV6['cosmetics'] {
  const c = isObj(x) ? x : {};
  const eq = isObj(c['equipped']) ? c['equipped'] : {};
  const owned = Array.isArray(c['owned']) ? c['owned'].filter(isStr) : [];
  return {
    owned,
    equipped: {
      ball: isStr(eq['ball']) ? eq['ball'] : DEFAULT_BALL,
      trail: isStr(eq['trail']) ? eq['trail'] : DEFAULT_TRAIL,
    },
  };
}

/** Each setting that is missing or of the wrong kind takes its default (SAV-21). */
function salvageSettings(x: unknown): Settings {
  const raw = isObj(x) ? x : {};
  const d = defaultSave('').settings;
  const bool = (k: keyof Settings): boolean => {
    const v = raw[k];
    return isBool(v) ? v : (d[k] as boolean);
  };
  const aim = raw['aimGuide'];
  const ability = raw['lastAbility'];
  const diff = raw['difficulty'];
  const st: Settings = {
    sound: bool('sound'),
    music: bool('music'),
    sfxVolume: d.sfxVolume,
    musicVolume: d.musicVolume,
    menuTrack: d.menuTrack,
    haptics: bool('haptics'),
    aimGuide: aim === 'short' || aim === 'long' ? aim : d.aimGuide,
    reducedMotion: bool('reducedMotion'),
    // Checked against the owned themes once cosmetics are known.
    theme: isThemeId(raw['theme']) ? raw['theme'] : DEFAULT_THEME,
    leftHanded: bool('leftHanded'),
    lastAbility: isAbility(ability) ? ability : d.lastAbility,
    // SAV-15: an unknown difficulty loads as Easy.
    difficulty: diff === 'easy' || diff === 'medium' || diff === 'hard' ? diff : 'easy',
    // SAV-27: added without a version bump; missing or unknown loads as Standard.
    textSize: TEXT_SIZES.includes(raw['textSize'] as TextSize)
      ? (raw['textSize'] as TextSize)
      : 'standard',
  };
  normalizeAudio(st, raw);
  return st;
}

/** A flag that isn't a boolean loads as seen; Help › Replay tour shows it again (SAV-14). */
function salvageOnboarding(x: unknown): SaveV6['onboarding'] {
  const o = isObj(x) ? x : {};
  const home = o['home'];
  const game = o['game'];
  return { home: isBool(home) ? home : true, game: isBool(game) ? game : true };
}

/** SAV-17: audio settings added without a version bump; music follows sound on older saves. */
function normalizeAudio(st: Settings, raw: Obj): void {
  if (!isBool(raw['music'])) st.music = st.sound;
  const vol = (v: unknown, d: number) => (isNum(v) ? Math.min(10, Math.max(0, Math.round(v))) : d);
  st.sfxVolume = vol(raw['sfxVolume'], DEFAULT_SFX_VOLUME);
  st.musicVolume = vol(raw['musicVolume'], DEFAULT_MUSIC_VOLUME);
  // SAV-18: unknown or missing menu track loads as Orbit.
  const track = raw['menuTrack'];
  st.menuTrack = isMenuTrack(track) ? track : DEFAULT_MENU_TRACK;
}

/**
 * SAV-11: defaults always owned, unknown ids dropped, equipped items owned (else defaults).
 * Supporter items are never stored in `owned`; they are owned while Supporter is (IAP-03).
 */
function normalizeCosmetics(save: SaveV6): void {
  const owned = [DEFAULT_BALL, DEFAULT_TRAIL];
  for (const id of save.cosmetics.owned) {
    const kind = cosmeticKind(id);
    if (kind === null || owned.includes(id) || isSupporterItem(id)) continue;
    // Built-in themes are always owned and never stored.
    if (kind === 'theme' && !isShopTheme(id.slice(6))) continue;
    owned.push(id);
  }
  const eq = save.cosmetics.equipped;
  save.cosmetics = {
    owned,
    equipped: {
      ball:
        cosmeticKind(eq.ball) === 'ball' &&
        (isSupporterItem(eq.ball) ? save.purchases.supporter : owned.includes(eq.ball))
          ? eq.ball
          : DEFAULT_BALL,
      trail:
        cosmeticKind(eq.trail) === 'trail' && owned.includes(eq.trail) ? eq.trail : DEFAULT_TRAIL,
    },
  };
}

/** Parse and validate a stored save. Returns null when it isn't a valid (or migratable) save. */
export function parseSave(raw: string): SaveV6 | null {
  let x: unknown;
  try {
    x = JSON.parse(raw);
  } catch {
    return null;
  }
  const r = validateSave(x);
  return r.ok ? r.value : null;
}

/**
 * RULE-META-04: a fresh save that keeps the settings (a shop theme falls back to the default),
 * the tours, purchases (RULE-META-08), the daily streak and the once-per-device sign-in bonus.
 */
export function resetProgress(save: SaveV6, nowIso: string): SaveV6 {
  const fresh = defaultSave(nowIso);
  fresh.settings = { ...save.settings };
  fresh.onboarding = { ...save.onboarding };
  fresh.purchases = {
    ...save.purchases,
    granted: [...save.purchases.granted],
    revoked: [...save.purchases.revoked],
  };
  fresh.daily = { ...save.daily };
  fresh.gameCenter.signInBonus = save.gameCenter.signInBonus;
  if (isShopTheme(fresh.settings.theme)) fresh.settings.theme = DEFAULT_THEME;
  return fresh;
}

// ---- load -------------------------------------------------------------------------------------

export interface LoadResult {
  save: SaveV6;
  recoveredFrom: 'primary' | 'backup' | 'quarantine' | 'defaults';
  /** True when a stored save existed but couldn't be read (show a toast once). */
  corrupt: boolean;
  /**
   * True when storage itself failed (a read, or the quarantine copy): open the store with
   * `persist: false` so nothing is written over the real save this session (SAV-23).
   */
  readFailed: boolean;
}

type Read = { ok: true; raw: string | null } | { ok: false };

/** Read a key, trying twice; a failed read is not "no save" (SAV-23). */
async function read(storage: Storage, key: string): Promise<Read> {
  for (let i = 0; i < 2; i++) {
    try {
      return { ok: true, raw: await storage.get(key) };
    } catch {
      // try once more
    }
  }
  return { ok: false };
}

/** The `version` a stored save claims, 0 if it has none. */
function storedVersion(raw: string): number {
  try {
    const x: unknown = JSON.parse(raw);
    const v = isObj(x) ? x['version'] : null;
    return isNum(v) ? v : 0;
  } catch {
    return 0;
  }
}

/** A newer build's save outranks a damaged one in quarantine. */
const quarantineRank = (raw: string) => (storedVersion(raw) > SAVE_VERSION ? 2 : 1);

/** Keep an unreadable save where no write ever rotates it away (SAV-22). False if that failed. */
async function quarantine(storage: Storage, raw: string): Promise<boolean> {
  const held = await read(storage, QUARANTINE_KEY);
  if (!held.ok) return false;
  if (held.raw === raw) return true;
  if (held.raw !== null && quarantineRank(held.raw) > quarantineRank(raw)) return true;
  try {
    await storage.set(QUARANTINE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export async function loadSave(storage: Storage, clock: Clock): Promise<LoadResult> {
  const fresh = (corrupt: boolean, readFailed: boolean): LoadResult => ({
    save: defaultSave(isoNow(clock)),
    recoveredFrom: 'defaults',
    corrupt,
    readFailed,
  });
  const primary = await read(storage, SAVE_KEY);
  if (!primary.ok) return fresh(false, true);
  let corrupt = false;
  let storageFailed = false;
  if (primary.raw !== null) {
    const save = parseSave(primary.raw);
    if (save) {
      // Back on a build that reads a save quarantined by an older one: restore it.
      const held = await read(storage, QUARANTINE_KEY);
      if (held.ok && held.raw !== null && storedVersion(held.raw) > storedVersion(primary.raw)) {
        const back = parseSave(held.raw);
        if (back)
          return { save: back, recoveredFrom: 'quarantine', corrupt: false, readFailed: false };
      }
      return { save, recoveredFrom: 'primary', corrupt: false, readFailed: false };
    }
    corrupt = true;
    storageFailed = !(await quarantine(storage, primary.raw));
  }
  const backup = await read(storage, BACKUP_KEY);
  if (!backup.ok) return fresh(corrupt, true);
  if (backup.raw !== null) {
    const save = parseSave(backup.raw);
    if (save) return { save, recoveredFrom: 'backup', corrupt, readFailed: storageFailed };
    corrupt = true;
  }
  return fresh(corrupt, storageFailed);
}

function isoNow(clock: Clock): string {
  return new Date(clock.wallNow()).toISOString();
}

// ---- store ------------------------------------------------------------------------------------

/** Failed writes in a row before the player is told (SAV-24). */
const FAILURES_TO_REPORT = 2;

/** In-memory save with debounced persistence (SAV-06, SAV-08, SAV-22..24). */
export class SaveStore {
  private save: SaveV6;
  private dirty = false;
  private timer: unknown = null;
  /** The last write; resolves true once the save reached storage. */
  private writing: Promise<boolean> = Promise.resolve(true);
  private failures = 0;
  private failureListener: (() => void) | null = null;
  private readonly persist: boolean;

  constructor(
    private readonly storage: Storage,
    private readonly clock: Clock,
    initial: SaveV6,
    /** `persist: false` never writes (storage failed at launch, SAV-23). */
    opts: { persist?: boolean } = {},
  ) {
    this.save = initial;
    this.persist = opts.persist ?? true;
  }

  get(): SaveV6 {
    return this.save;
  }

  /** Called once when writes keep failing; again only after a success and new failures. */
  onPersistFailure(cb: () => void): void {
    this.failureListener = cb;
  }

  /** Mutate the save; persisted 500 ms after the last change (or on flush). */
  update(fn: (s: SaveV6) => void): void {
    fn(this.save);
    this.dirty = true;
    if (this.timer !== null) this.clock.clearTimeout(this.timer);
    this.timer = this.clock.setTimeout(() => {
      this.timer = null;
      void this.write();
    }, SAVE_DEBOUNCE_MS);
  }

  /** Swap in a whole new save (import, reset) and write it now; the old primary becomes `.bak`. */
  replace(next: SaveV6): Promise<boolean> {
    this.save = next;
    this.dirty = true;
    return this.flush();
  }

  /**
   * Write now (backgrounding, quitting, purchases). Resolves true once the save is in storage
   * (or nothing changed), false when the write failed or this store doesn't persist (SAV-24).
   */
  flush(): Promise<boolean> {
    if (this.timer !== null) {
      this.clock.clearTimeout(this.timer);
      this.timer = null;
    }
    return this.write();
  }

  /** Resolves when any in-progress write finished. */
  async idle(): Promise<void> {
    await this.writing;
  }

  private write(): Promise<boolean> {
    if (!this.persist) return Promise.resolve(false);
    if (!this.dirty) return this.writing;
    this.dirty = false;
    this.save.updatedAt = isoNow(this.clock);
    const json = JSON.stringify(this.save);
    // Writes are chained so the backup copy and the primary never interleave.
    this.writing = this.writing.then(async () => {
      try {
        const old = await this.storage.get(SAVE_KEY);
        // An unreadable primary never replaces a good backup (SAV-22; loadSave quarantined it).
        if (old !== null && parseSave(old) !== null) await this.storage.set(BACKUP_KEY, old);
        await this.storage.set(SAVE_KEY, json);
        this.failures = 0;
        return true;
      } catch {
        this.dirty = true; // retry on the next change or flush
        this.failures += 1;
        if (this.failures === FAILURES_TO_REPORT) this.failureListener?.();
        return false;
      }
    });
    return this.writing;
  }
}
