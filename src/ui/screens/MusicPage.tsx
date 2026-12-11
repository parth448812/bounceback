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
    case 'heartbeat':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-heartbeat">
          <path d="M0 56 H100" class="hb-grid" />
          <path
            d="M0 56 H30 L38 40 L46 72 L54 22 L62 64 L68 56 H100"
            pathLength={100}
            class="hb-line"
          />
          <circle cx="54" cy="22" r="9" class="halo hb-halo" />
          <circle cx="54" cy="22" r="4.5" class="ball hb-dot" />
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
    case 'burst':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-burst">
          <g class="rays">
            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (
              <rect
                key={i}
                x="48"
                y="4"
                width="4"
                height="16"
                rx="2"
                class={i % 2 ? 'ray alt' : 'ray'}
                transform={`rotate(${i * 30} 50 50)`}
              />
            ))}
          </g>
          <circle cx="50" cy="50" r="26" class="sun-halo" />
          <circle cx="50" cy="50" r="19" class="sun" />
        </svg>
      );
    case 'grid':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-grid">
          <defs>
            <clipPath id="neon-floor">
              <rect x="0" y="58" width="100" height="42" />
            </clipPath>
          </defs>
          <circle cx="50" cy="50" r="24" class="sun" />
          {[38, 45, 51, 56].map((y, i) => (
            <rect key={y} x="20" y={y} width="60" height={1.5 + i * 0.6} class="cut" />
          ))}
          <rect x="0" y="57" width="100" height="43" class="floor" />
          <g clip-path="url(#neon-floor)">
            {[-60, -30, -10, 10, 30, 50, 70, 90, 110, 130, 160].map((x) => (
              <path key={x} d={`M50 58 L${x} 100`} class="gline" />
            ))}
            <g class="glines-h">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <rect key={i} x="0" y={58 + i * 8} width="100" height="1.2" class="gline-h" />
              ))}
            </g>
          </g>
          <rect x="0" y="57" width="100" height="1.6" class="horizon" />
        </svg>
      );
    case 'disco':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-disco">
          <defs>
            <clipPath id="disco-ball">
              <circle cx="50" cy="54" r="26" />
            </clipPath>
          </defs>
          <rect x="49" y="0" width="2" height="28" class="string" />
          <circle cx="50" cy="54" r="26" class="ball-body" />
          <g clip-path="url(#disco-ball)">
            <g class="tiles">
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((c) =>
                [0, 1, 2, 3, 4, 5].map((r) => (
                  <rect
                    key={`${c}-${r}`}
                    x={c * 9 - 4}
                    y={28 + r * 9}
                    width="8"
                    height="8"
                    rx="1"
                    class={(c + r) % 3 === 0 ? 'tile lit' : 'tile'}
                  />
                )),
              )}
            </g>
          </g>
          {[
            [18, 22],
            [82, 30],
            [14, 78],
            [86, 82],
          ].map(([x, y], i) => (
            <path
              key={i}
              d={`M${x} ${(y ?? 0) - 6}L${(x ?? 0) + 1.5} ${(y ?? 0) - 1.5}L${(x ?? 0) + 6} ${y}L${(x ?? 0) + 1.5} ${(y ?? 0) + 1.5}L${x} ${(y ?? 0) + 6}L${(x ?? 0) - 1.5} ${(y ?? 0) + 1.5}L${(x ?? 0) - 6} ${y}L${(x ?? 0) - 1.5} ${(y ?? 0) - 1.5}z`}
              class="sparkle"
              style={{ '--k': i }}
            />
          ))}
        </svg>
      );
    case 'palm':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-palm">
          <circle cx="74" cy="34" r="16" class="sun-halo" />
          <circle cx="74" cy="34" r="11" class="sun" />
          <path d="M34 92 Q30 60 40 34" class="trunk" />
          <g class="fronds">
            <path d="M40 34 C30 18 14 16 2 30 C16 24 30 26 40 34z" class="frond" />
            <path d="M40 34 C36 16 26 4 10 4 C24 12 32 20 40 34z" class="frond alt" />
            <path d="M40 34 C46 16 58 6 74 10 C60 16 50 22 40 34z" class="frond" />
            <path d="M40 34 C56 22 70 26 80 42 C66 34 54 32 40 34z" class="frond alt" />
            <path d="M40 34 C30 36 18 46 14 60 C24 48 32 42 40 34z" class="frond" />
            <circle cx="40" cy="35" r="3.5" class="nut" />
          </g>
          <g class="wave w0" style={{ '--k': 0 }}>
            <path d="M0 80 q12.5 -6 25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 V100 H0z" />
          </g>
        </svg>
      );
    case 'skyline':
      return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" class="art art-skyline">
          <circle cx="78" cy="22" r="7" class="moon-disc" />
          {[
            [4, 46],
            [20, 30],
            [36, 54],
            [50, 22],
            [66, 40],
            [82, 50],
          ].map(([x, h], i) => (
            <g key={i} class="bldg" style={{ '--k': i }}>
              <rect x={x} y={96 - (h ?? 0)} width="14" height={h} rx="1.5" class="tower" />
              {[0, 1, 2].map((w) =>
                (h ?? 0) > 14 + w * 12 ? (
                  <rect
                    key={w}
                    x={(x ?? 0) + 4}
                    y={100 - (h ?? 0) + w * 12}
                    width="6"
                    height="4"
                    rx="1"
                    class="win"
                    style={{ '--w': (i * 3 + w) % 5 }}
                  />
                ) : null,
              )}
            </g>
          ))}
          <rect x="0" y="95" width="100" height="5" class="street" />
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

/** The Music page: Now playing on top, the track sleeves below (GDD §14). */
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
          <h3 class="group-label">Tracks</h3>
          <div class="sleeves" role="group" aria-label="Tracks">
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
          Your pick plays everywhere, in menus and in runs. Pulse builds when you're in danger.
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
