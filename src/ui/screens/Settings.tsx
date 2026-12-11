import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { menuMusic } from '../../content/menuMusic';
import {
  BUILTIN_THEMES,
  SHOP_THEMES,
  SUPPORTER_THEMES,
  THEMES,
  type ThemeId,
} from '../../content/themes';
import type { ImportError } from '../../meta/exportCode';
import type { Settings as S } from '../../meta/save';
import { focusFirst } from '../focus';
import NOTICES from '../legal/notices.json';
import { PRIVACY_POINTS, PRIVACY_SUMMARY, PRIVACY_URL } from '../legal/privacy';
import { TEXT_SIZE_NAME, nextTextSize } from '../textSize';
import { MusicPage } from './MusicPage';
import { CreatorCard } from '../components/CreatorCard';

export interface SettingsProps {
  settings: S;
  version: string;
  /** Coin balance: Reset's last confirmation names it (UI-06). */
  coins: number;
  /** Owned cosmetics: bought shop themes join the theme picker. */
  owned: readonly string[];
  exportCode: () => string;
  /** Import a pasted code; null on success. */
  onImport: (code: string) => ImportError | null;
  onReset: () => void;
  /** Help › Replay tour: show the first-time tours again. */
  onReplayTour: () => void;
  /** Game Center (GC-05): the group shows only where it exists; rows open Apple's view. */
  gameCenter?: { available: boolean; alias: string | null } | undefined;
  onGameCenter?: ((view: 'leaderboards' | 'achievements') => void) | undefined;
  onChange: (patch: Partial<S>) => void;
  onBack: () => void;
}

/** What a refused import says (GDD §10.1). */
export const IMPORT_MESSAGES: Readonly<Record<ImportError, string>> = {
  CRC: "That code is damaged. Check it's complete.",
  PREFIX: "That isn't a Bounceback save code.",
  VERSION: 'That code is from a newer version of the game.',
  SCHEMA: "That code didn't work. Check you copied all of it.",
};

type Page = 'main' | 'music' | 'export' | 'import' | 'privacy' | 'credits' | 'licences';

/** Small 24×24 line icons for the rows. */
const ICONS = {
  sound: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11',
  disc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6.5 12a5.5 5.5 0 0 1 5.5-5.5',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  haptics: 'M8 3h8v18H8zM4 8v8M20 8v8M11 18h2',
  aim: 'M5 20l3-4M10 13l2-3M14 8l2-3M18 3l1-1',
  motion: 'M3 12h4l2-5 4 10 2-5h6',
  hand: 'M8 13V5a1.5 1.5 0 0 1 3 0v6m0-1V4a1.5 1.5 0 0 1 3 0v6m0-1V5a1.5 1.5 0 0 1 3 0v8c0 4-2.5 7-6.5 7S7 18 5 15l-1.5-2.5a1.5 1.5 0 0 1 2.5-1.6L8 13',
  theme:
    'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2 0-1.5-1.5-2-1.5-3.5S14 13 15.5 13H18a3 3 0 0 0 3-3c0-4-4-7-9-7zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01',
  export: 'M12 15V3M7 8l5-5 5 5M5 14v6h14v-6',
  import: 'M12 3v12M7 10l5 5 5-5M5 14v6h14v-6',
  reset: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  replay: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5',
  privacy: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  credits: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  text: 'M3 19l5-14 5 14M5 14h6M15 19l3-8 3 8M16 16.5h4',
  orbit:
    'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM20.5 9A9 9 0 1 1 15 3.5M19 3.5a1.5 1.5 0 1 0 0 .01',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  doc: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
  copy: 'M9 9h10v12H9zM5 15V3h10',
  trophy:
    'M7 4h10v3a5 5 0 0 1-10 0zM7 6H4.5a2.5 2.5 0 0 0 3 3M17 6h2.5a2.5 2.5 0 0 1-3 3M12 12v4M8.5 20h7M9.5 16h5v4h-5z',
  medal:
    'M8 3l2.5 6M16 3l-2.5 6M12 21a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM12 13l1 2 2 .3-1.5 1.4.4 2.1-1.9-1-1.9 1 .4-2.1L9 15.3l2-.3z',
} as const;
type IconId = keyof typeof ICONS;

function RowIcon({ icon, tone }: { icon: IconId; tone: 1 | 2 | 3 | 4 }) {
  return (
    <span
      class="set-icon"
      aria-hidden="true"
      style={{ background: `var(--ramp-${tone})`, color: `var(--ramp-ink-${tone})` }}
    >
      <svg viewBox="0 0 24 24">
        <path d={ICONS[icon]} />
      </svg>
    </span>
  );
}

function Switch(p: {
  label: string;
  icon: IconId;
  tone: 1 | 2 | 3 | 4;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={p.on ? 'true' : 'false'}
      aria-label={p.label}
      class="set-row"
      onClick={p.onToggle}
    >
      <RowIcon icon={p.icon} tone={p.tone} />
      <span class="set-label">{p.label}</span>
      <span class={`switch${p.on ? ' on' : ''}`} aria-hidden="true">
        <i class="switch-knob" />
      </span>
    </button>
  );
}

/** A 0–10 volume slider row under its switch (GDD §14, UI-44); disabled while the switch is off. */
function VolumeRow(p: { label: string; value: number; on: boolean; onSet: (v: number) => void }) {
  return (
    <div class={`set-row set-volume${p.on ? '' : ' off'}`}>
      <span class="set-volume-pad" aria-hidden="true" />
      <input
        type="range"
        min={0}
        max={10}
        step={1}
        value={p.value}
        disabled={!p.on}
        aria-label={p.label}
        style={{ '--fill': `${p.value * 10}%` }}
        onInput={(e) => {
          p.onSet(Number(e.currentTarget.value));
        }}
      />
    </div>
  );
}

function LinkRow(p: {
  label: string;
  icon: IconId;
  tone: 1 | 2 | 3 | 4;
  danger?: boolean;
  /** Current value shown before the chevron (and in the accessible name). */
  value?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class={`set-row link${p.danger ? ' danger-row' : ''}`}
      aria-label={p.value ? `${p.label}: ${p.value}` : p.label}
      onClick={p.onClick}
    >
      <RowIcon icon={p.icon} tone={p.tone} />
      <span class="set-label">{p.label}</span>
      {p.value && <span class="set-value">{p.value}</span>}
      <svg class="chev" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}

/**
 * Settings › Game Center (GC-05, GDD §13 RULE-META-12): signed in, the player's nickname opens
 * the leaderboards and Achievements the achievements; signed out, a note (GameKit only offers
 * its sign-in once per launch, so the Settings app is the way back in).
 */
function GameCenterGroup(p: {
  alias: string | null;
  onShow: ((view: 'leaderboards' | 'achievements') => void) | undefined;
}) {
  return (
    <section class="settings-group gc-group" aria-label="Game Center">
      <h3 class="group-label">Game Center</h3>
      <div class="group-card">
        {p.alias !== null ? (
          <>
            <button
              type="button"
              class="set-row link gc-player"
              aria-label={`Signed in as ${p.alias}, Leaderboards`}
              onClick={() => {
                p.onShow?.('leaderboards');
              }}
            >
              <RowIcon icon="trophy" tone={4} />
              <span class="set-label gc-who">
                <small>Signed in as</small> <b>{p.alias}</b>
              </span>
              <span class="set-value">Leaderboards</span>
              <svg class="chev" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
            <LinkRow
              label="Achievements"
              icon="medal"
              tone={2}
              onClick={() => {
                p.onShow?.('achievements');
              }}
            />
          </>
        ) : (
          <div class="set-row gc-off">
            <RowIcon icon="trophy" tone={1} />
            <span class="set-label">Not signed in, use the Settings app</span>
          </div>
        )}
      </div>
    </section>
  );
}

/** Back chevron + title, as on Settings, Music and Shop (UI-56). DOM-last; CSS shows it on top. */
function PageHead(p: { title: string; onBack: () => void }) {
  return (
    <header class="map-header settings-head">
      <button type="button" class="icon" aria-label="Back" onClick={p.onBack}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.5" />
        </svg>
      </button>
      <h2>{p.title}</h2>
    </header>
  );
}

/** A Settings sub-page (UI-56): the Settings header and sky, content in group cards. */
function SubPage(p: {
  title: string;
  onBack: () => void;
  /** Long pages start at the top and scroll instead of centring. */
  long?: boolean;
  children: preact.ComponentChildren;
}) {
  return (
    <main
      class={`screen settings sub-page${p.long ? ' long' : ''}`}
      data-screen="SETTINGS"
      data-testid="settings"
    >
      <div class="map-sky" aria-hidden="true" />
      <div class="settings-scroll sub-scroll">
        <div class="sub-body">{p.children}</div>
      </div>
      <PageHead title={p.title} onBack={p.onBack} />
    </main>
  );
}

function ExportPage(p: { code: string; onBack: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <SubPage title="Export save" onBack={p.onBack}>
      <section class="group-card sub-card">
        <p class="sub-lead">
          <RowIcon icon="export" tone={2} />
          Keep this code somewhere safe. Import it on any device to get your progress back.
        </p>
        <textarea class="save-code" aria-label="Save code" readOnly rows={5} value={p.code} />
        <button
          type="button"
          class="primary"
          onClick={() => {
            // Clipboard needs a secure context; without it the code can still be selected by hand.
            if (!('clipboard' in navigator)) return;
            navigator.clipboard
              .writeText(p.code)
              .then(() => {
                setCopied(true);
              })
              .catch(() => undefined);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </section>
    </SubPage>
  );
}

function ImportPage(p: { onImport: (code: string) => ImportError | null; onBack: () => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <SubPage title="Import save" onBack={p.onBack}>
      <section class="group-card sub-card">
        <p class="sub-lead">
          <RowIcon icon="import" tone={3} />
          Paste a save code. It replaces your levels, stats and items. Your coins stay on this
          device.
        </p>
        <textarea
          class="save-code"
          aria-label="Paste a save code"
          rows={5}
          value={text}
          onInput={(e) => {
            setText((e.target as HTMLTextAreaElement).value);
          }}
        />
        <button
          type="button"
          class="primary"
          onClick={() => {
            const err = p.onImport(text);
            setMsg(
              err === null
                ? { ok: true, text: 'Save imported' }
                : { ok: false, text: IMPORT_MESSAGES[err] },
            );
          }}
        >
          Import
        </button>
        {msg && (
          <p class={`import-msg${msg.ok ? ' ok' : ' bad'}`} role="status">
            {msg.text}
          </p>
        )}
      </section>
    </SubPage>
  );
}

/** Settings (GDD §10.1): toggles, theme picker, save group, Privacy and Credits pages. */
export function Settings(p: SettingsProps) {
  const { settings: s, onChange } = p;
  const [page, setPage] = useState<Page>('main');
  /** Reset progress: 0 = idle, 1 = first confirmation, 2 = final confirmation (UI-06). */
  const [resetStep, setResetStep] = useState(0);
  const back = () => {
    setPage('main');
  };
  // Moving between pages keeps keyboard / D-pad focus on the new page (UI-08).
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = document.querySelector('[data-screen="SETTINGS"]');
    if (el) focusFirst(el);
  }, [page]);
  if (page === 'music') return <MusicPage settings={s} onChange={onChange} onBack={back} />;
  if (page === 'export') return <ExportPage code={p.exportCode()} onBack={back} />;
  if (page === 'import') return <ImportPage onImport={p.onImport} onBack={back} />;
  if (page === 'privacy')
    return (
      <SubPage title="Privacy" onBack={back}>
        <section class="group-card sub-card">
          <p class="sub-lead">
            <RowIcon icon="privacy" tone={2} />
            {PRIVACY_SUMMARY}
          </p>
        </section>
        <ul class="group-card privacy-list">
          {PRIVACY_POINTS.map((pt) => (
            <li key={pt.title} class="privacy-row">
              <RowIcon icon="shield" tone={4} />
              <span>
                <strong>{pt.title}</strong>
                <span>{pt.text}</span>
              </span>
            </li>
          ))}
        </ul>
        {/* Capacitor opens a link that leaves the app in Safari (QA-T4-05, guideline 5.1.1). */}
        <a class="policy-link" href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
          Full privacy policy
        </a>
      </SubPage>
    );
  if (page === 'credits') {
    const reduced =
      s.reducedMotion ||
      (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    return (
      <SubPage title="Credits" long onBack={back}>
        <CreatorCard reducedMotion={reduced} />
        <div class="group-card">
          <LinkRow
            label="Open-source licences"
            icon="doc"
            tone={2}
            onClick={() => {
              setPage('licences');
            }}
          />
        </div>
        <p class="sub center">© 2026 Parth Patel. All rights reserved.</p>
      </SubPage>
    );
  }
  if (page === 'licences')
    return (
      <SubPage
        title="Licences"
        long
        onBack={() => {
          setPage('credits');
        }}
      >
        <p class="sub">Bounceback includes these open-source packages and font. Thank you.</p>
        {NOTICES.texts.map((text, i) => (
          <section class="licence-group" key={i}>
            <ul class="notice-list">
              {NOTICES.packages
                .filter((n) => n.text === i)
                .map((n) => (
                  <li key={n.name} data-testid={`notice-${n.name}`}>
                    <strong>{n.name}</strong> <span class="licence-id">{n.license}</span>
                    {n.copyright.map((c) => (
                      <span class="licence-copy" key={c}>
                        {c}
                      </span>
                    ))}
                  </li>
                ))}
            </ul>
            <pre class="licence-text">{text}</pre>
          </section>
        ))}
      </SubPage>
    );

  const themes: ThemeId[] = [
    ...BUILTIN_THEMES,
    // Owned Supporter and shop themes (the view lists Supporter items while Supporter is owned).
    ...[...SUPPORTER_THEMES, ...SHOP_THEMES].filter((t) => p.owned.includes(`theme.${t}`)),
  ];
  const setMotion = (on: boolean) => {
    onChange({ reducedMotion: on });
  };
  return (
    <main
      class={`screen settings${s.reducedMotion ? ' still' : ''}`}
      data-screen="SETTINGS"
      data-testid="settings"
    >
      <div class="map-sky" aria-hidden="true" />
      <div class="settings-scroll">
        {/* Two columns when the window is wide enough (iPad landscape, QA-T6-13). */}
        <div class="settings-cols">
          <section class="settings-group" aria-label="Game feel">
            <h3 class="group-label">Game feel</h3>
            <div class="group-card">
              <Switch
                label="Sound effects"
                icon="sound"
                tone={4}
                on={s.sound}
                onToggle={() => {
                  onChange({ sound: !s.sound });
                }}
              />
              <VolumeRow
                label="Sound effects volume"
                value={s.sfxVolume}
                on={s.sound}
                onSet={(v) => {
                  onChange({ sfxVolume: v });
                }}
              />
              <Switch
                label="Music"
                icon="music"
                tone={1}
                on={s.music}
                onToggle={() => {
                  onChange({ music: !s.music });
                }}
              />
              <VolumeRow
                label="Music volume"
                value={s.musicVolume}
                on={s.music}
                onSet={(v) => {
                  onChange({ musicVolume: v });
                }}
              />
              <LinkRow
                label="Music track"
                icon="disc"
                tone={2}
                value={menuMusic(s.menuTrack).name}
                onClick={() => {
                  setPage('music');
                }}
              />
              <Switch
                label="Haptics"
                icon="haptics"
                tone={3}
                on={s.haptics}
                onToggle={() => {
                  onChange({ haptics: !s.haptics });
                }}
              />
              {/* One toggle for the whole row, like the switches (0.7.0 feedback). */}
              <button
                type="button"
                class="set-row"
                aria-label={`Aim guide: ${s.aimGuide === 'short' ? 'Short' : 'Long'}`}
                onClick={() => {
                  onChange({ aimGuide: s.aimGuide === 'short' ? 'long' : 'short' });
                }}
              >
                <RowIcon icon="aim" tone={2} />
                <span class="set-label">Aim guide</span>
                <span class="segmented" aria-hidden="true">
                  <span class={s.aimGuide === 'short' ? 'on' : ''}>Short</span>
                  <span class={s.aimGuide === 'long' ? 'on' : ''}>Long</span>
                </span>
              </button>
              {/* GDD §10.1, SAV-28: Home's orbiting balls as classic dots or the equipped ball. */}
              <button
                type="button"
                class="set-row"
                aria-label={`Home orbits: ${s.homeOrbit === 'ball' ? 'My ball' : 'Classic'}`}
                onClick={() => {
                  onChange({ homeOrbit: s.homeOrbit === 'ball' ? 'classic' : 'ball' });
                }}
              >
                <RowIcon icon="orbit" tone={1} />
                <span class="set-label">Home orbits</span>
                <span class="segmented" aria-hidden="true">
                  <span class={s.homeOrbit === 'ball' ? '' : 'on'}>Classic</span>
                  <span class={s.homeOrbit === 'ball' ? 'on' : ''}>My ball</span>
                </span>
              </button>
              <Switch
                label="Reduced motion"
                icon="motion"
                tone={4}
                on={s.reducedMotion}
                onToggle={() => {
                  setMotion(!s.reducedMotion);
                }}
              />
              <Switch
                label="Left-handed HUD"
                icon="hand"
                tone={3}
                on={s.leftHanded}
                onToggle={() => {
                  onChange({ leftHanded: !s.leftHanded });
                }}
              />
              {/* QA-T6-08: menus zoom by this (and by the iPhone's Text Size when bigger). */}
              <button
                type="button"
                class="set-row"
                aria-label={`Text size: ${TEXT_SIZE_NAME[s.textSize]}`}
                onClick={() => {
                  onChange({ textSize: nextTextSize(s.textSize) });
                }}
              >
                <RowIcon icon="text" tone={1} />
                <span class="set-label">Text size</span>
                <span class="segmented three" aria-hidden="true">
                  <span class={s.textSize === 'standard' ? 'on' : ''}>A</span>
                  <span class={s.textSize === 'large' ? 'on' : ''}>A+</span>
                  <span class={s.textSize === 'larger' ? 'on' : ''}>A++</span>
                </span>
              </button>
            </div>
          </section>
          <section class="settings-group" aria-label="Theme">
            <h3 class="group-label">Theme</h3>
            <div class="theme-picker" role="radiogroup" aria-label="Theme">
              {themes.map((id) => {
                const t = THEMES[id];
                const on = s.theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={on ? 'true' : 'false'}
                    aria-label={t.name}
                    class={`theme-option${on ? ' on' : ''}`}
                    onClick={() => {
                      onChange({ theme: id });
                    }}
                  >
                    <span
                      class="theme-board"
                      style={{ background: t.css['--bg'] }}
                      aria-hidden="true"
                    >
                      {t.pixi.blockRamp.slice(1, 5).map((c, i) => (
                        <i key={i} style={{ background: `#${c.toString(16).padStart(6, '0')}` }} />
                      ))}
                      <b style={{ background: t.css['--accent'] }} />
                    </span>
                    <span class="theme-name">{t.name}</span>
                    {on && (
                      <svg class="theme-check" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
          <section class="settings-group" aria-label="Save">
            <h3 class="group-label">Save</h3>
            <div class="group-card">
              <LinkRow
                label="Export save"
                icon="export"
                tone={2}
                onClick={() => {
                  setPage('export');
                }}
              />
              <LinkRow
                label="Import save"
                icon="import"
                tone={3}
                onClick={() => {
                  setPage('import');
                }}
              />
              {resetStep === 0 && (
                <LinkRow
                  label="Reset progress"
                  icon="reset"
                  tone={1}
                  danger
                  onClick={() => {
                    setResetStep(1);
                  }}
                />
              )}
            </div>
            {resetStep > 0 && (
              <div class="confirm" role="group" aria-label="Reset progress">
                <p>
                  {resetStep === 1
                    ? 'Reset all progress? Coins, levels, items and stats will be erased.'
                    : `This can't be undone. Your ${p.coins.toLocaleString('en-US')} ${p.coins === 1 ? 'coin goes' : 'coins go'} too, bought coins included. They can't be restored. Settings are kept.${p.gameCenter?.available ? ' Game Center scores and achievements stay.' : ''}`}
                </p>
                <button
                  type="button"
                  class="danger"
                  onClick={() => {
                    if (resetStep === 1) setResetStep(2);
                    else {
                      setResetStep(0);
                      p.onReset();
                    }
                  }}
                >
                  {resetStep === 1 ? 'Yes, reset' : 'Erase everything'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetStep(0);
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </section>
          <section class="settings-group" aria-label="Help">
            <h3 class="group-label">Help</h3>
            <div class="group-card">
              <LinkRow label="Replay tour" icon="replay" tone={4} onClick={p.onReplayTour} />
            </div>
          </section>
          {p.gameCenter?.available && (
            <GameCenterGroup alias={p.gameCenter.alias} onShow={p.onGameCenter} />
          )}
          <section class="settings-group" aria-label="About">
            <h3 class="group-label">About</h3>
            <div class="group-card">
              <LinkRow
                label="Privacy"
                icon="privacy"
                tone={2}
                onClick={() => {
                  setPage('privacy');
                }}
              />
              <LinkRow
                label="Credits"
                icon="credits"
                tone={3}
                onClick={() => {
                  setPage('credits');
                }}
              />
            </div>
          </section>
          <footer class="settings-foot">
            <i class="mini-core" aria-hidden="true" />
            <p class="version">Version {p.version}</p>
          </footer>
        </div>
      </div>
      {/* Last in the DOM so D-pad focus starts on Sound; CSS shows it on top (order: -1). */}
      <PageHead title="Settings" onBack={p.onBack} />
    </main>
  );
}
