// Music page (GDD §14.6, UI-46): a Settings sub-page with a spinning-record "Now playing" card and
// the menu tracks as animated record sleeves. Picking one turns Music on and plays it at once.
import { MENU_MUSIC, menuMusic, type MenuTrackId, type SleeveArt } from '../../content/menuMusic';
import type { Settings as S } from '../../meta/save';

export interface MusicPageProps {
  settings: S;
  onChange: (patch: Partial<S>) => void;
  onBack: () => void;
}

const EQ_BARS = [0, 1, 2, 3, 4];

/** Bars that bounce on the track's beat (the CSS reads --beat). */
function Equalizer({ bars, cls }: { bars: number; cls: string }) {
  return (
    <span class={cls} aria-hidden="true">
      {EQ_BARS.slice(0, bars).map((i) => (
        <i key={i} style={{ '--k': i }} />
      ))}
    </span>
  );
}

/** Animated sleeve art in the theme's ramp and accent; 100×100 box. */
function SleeveArtSvg({ art }: { art: SleeveArt }) {
  switch (art) {
    case 'rings':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-rings">
          <circle cx="50" cy="50" r="38" class="ring r1" />
          <circle cx="50" cy="50" r="26" class="ring r2" />
          <circle cx="50" cy="50" r="14" class="ring r3" />
          <circle cx="50" cy="50" r="6" class="core" />
          <g class="orbit">
            <circle cx="50" cy="12" r="10" class="halo" />
            <circle cx="50" cy="12" r="6" class="ball" />
          </g>
          <g class="orbit slow">
            <circle cx="50" cy="76" r="3.5" class="moon" />
          </g>
        </svg>
      );
    case 'strings':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-strings">
          <circle cx="66" cy="50" r="24" class="hole" />
          {[22, 33, 44, 56, 67, 78].map((y, i) => (
            <path
              key={y}
              d={`M4 ${y} Q50 ${y} 96 ${y}`}
              class={i === 2 ? 'string hot' : 'string'}
              style={{ '--k': i }}
            />
          ))}
          <rect x="18" y="14" width="5" height="72" rx="2" class="fret" />
          <rect x="34" y="14" width="3" height="72" rx="1.5" class="fret" />
        </svg>
      );
    case 'blobs':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-blobs">
          <defs>
            <clipPath id="lava-lamp-glass">
              <path d="M34 8h32l10 84H24z" />
            </clipPath>
          </defs>
          <path d="M34 8h32l10 84H24z" class="lamp" />
          <g clip-path="url(#lava-lamp-glass)">
            <circle cx="44" cy="80" r="12" class="blob b1" />
            <circle cx="58" cy="78" r="9" class="blob b2" />
            <circle cx="50" cy="84" r="7" class="blob b3" />
          </g>
          <rect x="22" y="88" width="56" height="10" rx="4" class="base" />
        </svg>
      );
    case 'waves':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-waves">
          <circle cx="72" cy="28" r="18" class="sun-halo" />
          <circle cx="72" cy="28" r="12" class="sun" />
          {[0, 1, 2].map((i) => (
            <g key={i} class={`wave w${i}`} style={{ '--k': i }}>
              <path
                d={`M0 ${52 + i * 14} q12.5 -9 25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 V100 H0z`}
              />
            </g>
          ))}
        </svg>
      );
    case 'keys':
      return (
        <svg viewBox="0 0 100 100" class="art art-keys">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <rect
              key={i}
              x={4 + i * 13.3}
              y="20"
              width="12.3"
              height="72"
              rx="3"
              class="wkey"
              style={{ '--k': i }}
            />
          ))}
          {[0, 1, 3, 4, 5].map((i) => (
            <rect
              key={i}
              x={13 + i * 13.3}
              y="20"
              width="8"
              height="44"
              rx="2"
              class="bkey"
              style={{ '--k': i }}
            />
          ))}
        </svg>
      );
  }
}

/** The Music page: Now playing on top, the five sleeves below (GDD §14.6). */
export function MusicPage(p: MusicPageProps) {
  const { settings: s, onChange } = p;
  const cur = menuMusic(s.menuTrack);
  const on = s.music;
  const pick = (id: MenuTrackId) => {
    onChange({ menuTrack: id, music: true });
  };
  return (
    <main
      class={`screen settings music-page${s.reducedMotion ? ' still' : ''}`}
      data-screen="SETTINGS"
      data-testid="settings"
    >
      <div class="map-sky" aria-hidden="true" />
      <div class="settings-scroll">
        <section
          class={`now-playing${on ? ' playing' : ' off'}`}
          aria-label="Now playing"
          style={{ '--beat': `${(60 / cur.bpm).toFixed(3)}s` }}
        >
          <div class="vinyl-stage" aria-hidden="true">
            <div class="vinyl-glow" />
            {/* Keyed by track so a new pick drops a fresh record onto the platter. */}
            <div class="vinyl" key={cur.id}>
              <div class="vinyl-grooves" />
              <div class="vinyl-label">
                <i class="mini-core" />
              </div>
              <div class="vinyl-shine" />
            </div>
            <div class="tonearm">
              <i />
            </div>
          </div>
          <div class="np-text">
            <p class="np-eyebrow">{on ? 'Now playing' : 'Music is off'}</p>
            <h3 class="np-title" key={cur.id}>
              {cur.name}
            </h3>
            <p class="np-vibe">
              {cur.vibe} <b>{cur.bpm} bpm</b>
            </p>
            {on ? (
              <Equalizer bars={5} cls="eq np-eq" />
            ) : (
              <button
                type="button"
                class="primary np-on"
                onClick={() => {
                  onChange({ music: true });
                }}
              >
                Turn music on
              </button>
            )}
          </div>
        </section>
        <section class="settings-group">
          <h3 class="group-label">Menu music</h3>
          <div class="sleeves" role="group" aria-label="Menu music">
            {MENU_MUSIC.map((m, i) => {
              const picked = s.menuTrack === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  class={`sleeve${picked ? ' on' : ''}${picked && on ? ' live' : ''}`}
                  aria-pressed={picked ? 'true' : 'false'}
                  aria-label={`${m.name}. ${m.vibe}, ${m.bpm} bpm`}
                  style={{ '--i': i, '--beat': `${(60 / m.bpm).toFixed(3)}s` }}
                  onClick={() => {
                    pick(m.id);
                  }}
                >
                  <span class="sleeve-art" aria-hidden="true">
                    <SleeveArtSvg art={m.art} />
                    <span class="sleeve-disc" />
                  </span>
                  <span class="sleeve-name">{m.name}</span>
                  <span class="sleeve-vibe">{m.vibe}</span>
                  {picked && (
                    <svg class="theme-check" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                  {picked && on && <Equalizer bars={3} cls="eq sleeve-eq" />}
                </button>
              );
            })}
          </div>
        </section>
        <p class="music-note">
          Plays on Home, Levels, Shop and Settings. In a run, the game's own music takes over and
          builds when you're in danger.
        </p>
      </div>
      <header class="map-header settings-head">
        <button type="button" class="icon" aria-label="Back" onClick={p.onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.5" />
          </svg>
        </button>
        <h2>Music</h2>
      </header>
    </main>
  );
}
