/**
 * Music picks (GDD §14): Orbit first, the default. The pick plays everywhere, runs included; Pulse
 * is the one that builds in danger. Vibe names only, never artist names.
 */
export type MenuTrackId =
  | 'orbit'
  | 'pulse'
  | 'glowup'
  | 'lavalamp'
  | 'bayou'
  | 'corner'
  | 'summer'
  | 'neon'
  | 'sunset'
  | 'island'
  | 'rooftop';

export type SleeveArt =
  | 'rings'
  | 'heartbeat'
  | 'strings'
  | 'blobs'
  | 'waves'
  | 'keys'
  | 'burst'
  | 'grid'
  | 'disco'
  | 'palm'
  | 'skyline';

export interface MenuMusic {
  id: MenuTrackId;
  name: string;
  vibe: string;
  bpm: number;
  art: SleeveArt;
}

export const MENU_MUSIC: readonly MenuMusic[] = [
  { id: 'orbit', name: 'Orbit', vibe: 'Chill lofi keys', bpm: 78, art: 'rings' },
  { id: 'pulse', name: 'Pulse', vibe: 'Builds with danger', bpm: 92, art: 'heartbeat' },
  { id: 'glowup', name: 'Glow Up', vibe: 'Guitar loop, half-time trap', bpm: 140, art: 'strings' },
  { id: 'lavalamp', name: 'Lava Lamp', vibe: 'Spacey synths, deep 808', bpm: 150, art: 'blobs' },
  { id: 'bayou', name: 'Bayou Bounce', vibe: 'Brass stabs, hat rolls', bpm: 76, art: 'waves' },
  { id: 'corner', name: 'Corner Store Club', vibe: 'Piano riff, hard claps', bpm: 92, art: 'keys' },
  {
    id: 'summer',
    name: 'Summer Static',
    vibe: 'Fuzz guitar, pop-punk drums',
    bpm: 150,
    art: 'burst',
  },
  { id: 'neon', name: 'Neon Diary', vibe: 'Pumping synths, big claps', bpm: 116, art: 'grid' },
  { id: 'sunset', name: 'Sunset Funk', vibe: 'Slap bass, horn hook', bpm: 100, art: 'disco' },
  { id: 'island', name: 'Island Hours', vibe: 'Marimba, dembow bounce', bpm: 104, art: 'palm' },
  {
    id: 'rooftop',
    name: 'Rooftop Bounce',
    vibe: 'Club kicks, bell hook',
    bpm: 140,
    art: 'skyline',
  },
];

export const DEFAULT_MENU_TRACK: MenuTrackId = 'orbit';

export function isMenuTrack(v: unknown): v is MenuTrackId {
  return typeof v === 'string' && MENU_MUSIC.some((m) => m.id === v);
}

export function menuMusic(id: MenuTrackId): MenuMusic {
  return MENU_MUSIC.find((m) => m.id === id) ?? (MENU_MUSIC[0] as MenuMusic);
}
