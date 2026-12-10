/** Menu music choices (GDD §14.6): Orbit first, the default. Vibe names only, never artist names. */
export type MenuTrackId = 'orbit' | 'glowup' | 'lavalamp' | 'bayou' | 'corner';

export type SleeveArt = 'rings' | 'strings' | 'blobs' | 'waves' | 'keys';

export interface MenuMusic {
  id: MenuTrackId;
  name: string;
  vibe: string;
  bpm: number;
  art: SleeveArt;
}

export const MENU_MUSIC: readonly MenuMusic[] = [
  { id: 'orbit', name: 'Orbit', vibe: 'Chill lofi keys', bpm: 78, art: 'rings' },
  { id: 'glowup', name: 'Glow Up', vibe: 'Guitar loop, half-time trap', bpm: 140, art: 'strings' },
  { id: 'lavalamp', name: 'Lava Lamp', vibe: 'Spacey synths, deep 808', bpm: 150, art: 'blobs' },
  { id: 'bayou', name: 'Bayou Bounce', vibe: 'Brass stabs, hat rolls', bpm: 76, art: 'waves' },
  { id: 'corner', name: 'Corner Store Club', vibe: 'Piano riff, hard claps', bpm: 92, art: 'keys' },
];

export const DEFAULT_MENU_TRACK: MenuTrackId = 'orbit';

export function isMenuTrack(v: unknown): v is MenuTrackId {
  return typeof v === 'string' && MENU_MUSIC.some((m) => m.id === v);
}

export function menuMusic(id: MenuTrackId): MenuMusic {
  return MENU_MUSIC.find((m) => m.id === id) ?? (MENU_MUSIC[0] as MenuMusic);
}
