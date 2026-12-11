// Save migrations (Tech Spec §6.3): MIGRATIONS[n] turns a version-n save into version n+1.
// Each step has a fixture pair in ./fixtures (SAV-05). Steps work on plain JSON; the result is
// validated by save.ts afterwards.

export const SAVE_VERSION = 6;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);

export const MIGRATIONS: Readonly<Record<number, (old: Obj) => Obj>> = {
  /** v1 → v2: the theme lives only in settings.theme; the default ball is `ball.classic`. */
  1: (old) => {
    const c = isObj(old['cosmetics']) ? old['cosmetics'] : {};
    const eq = isObj(c['equipped']) ? c['equipped'] : {};
    const rename = (id: unknown) => (id === 'ball.default' ? 'ball.classic' : id);
    const owned = (Array.isArray(c['owned']) ? c['owned'] : [])
      .map(rename)
      .filter((id) => id !== 'theme.default');
    for (const d of ['trail.none', 'ball.classic']) if (!owned.includes(d)) owned.unshift(d);
    return {
      ...old,
      version: 2,
      cosmetics: { owned, equipped: { ball: rename(eq['ball']), trail: eq['trail'] } },
    };
  },
  /** v2 → v3: first-time tour flags; players from before the tours see them once. */
  2: (old) => ({ ...old, version: 3, onboarding: { home: false, game: false } }),
  /** v3 → v4: Endless difficulty (Easy keeps `best`; Medium and Hard get their own). */
  3: (old) => {
    const endless = isObj(old['endless']) ? old['endless'] : {};
    const settings = isObj(old['settings']) ? old['settings'] : {};
    return {
      ...old,
      version: 4,
      endless: { ...endless, bestMedium: 0, bestHard: 0 },
      settings: { ...settings, difficulty: 'easy' },
    };
  },
  /** v4 → v5: Medium and Hard count their own runs; the old count stays Easy's `runs`. */
  4: (old) => {
    const endless = isObj(old['endless']) ? old['endless'] : {};
    return {
      ...old,
      version: 5,
      endless: {
        best: endless['best'],
        runs: endless['runs'],
        bestMedium: endless['bestMedium'],
        runsMedium: 0,
        bestHard: endless['bestHard'],
        runsHard: 0,
      },
    };
  },
  /**
   * v5 → v6 (M8): purchases, the daily streak, stored free power-ups and Game Center. Every save
   * before 1.0 was played on this device's TestFlight builds, so its bests become the played bests.
   */
  5: (old) => {
    const endless = isObj(old['endless']) ? old['endless'] : {};
    return {
      ...old,
      version: 6,
      purchases: { granted: [], revoked: [], supporter: false, supporterGranted: false },
      daily: { day: 0, last: null },
      freeAbilities: 0,
      gameCenter: {
        easy: endless['best'],
        medium: endless['bestMedium'],
        hard: endless['bestHard'],
        signInBonus: false,
      },
      achievementsPaid: [],
    };
  },
};

export type MigrateResult = { ok: true; value: Obj } | { ok: false; error: 'VERSION' | 'SCHEMA' };

/** Bring a stored save up to SAVE_VERSION. A version above it is 'VERSION'; no version 'SCHEMA'. */
export function migrate(x: unknown): MigrateResult {
  if (!isObj(x)) return { ok: false, error: 'SCHEMA' };
  let v = x['version'];
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) return { ok: false, error: 'SCHEMA' };
  if (v > SAVE_VERSION) return { ok: false, error: 'VERSION' };
  let cur = x;
  while (v < SAVE_VERSION) {
    const step = MIGRATIONS[v];
    if (!step) return { ok: false, error: 'SCHEMA' };
    cur = step(cur);
    v += 1;
  }
  return { ok: true, value: cur };
}
