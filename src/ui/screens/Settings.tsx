import { THEME_IDS, THEMES } from '../../content/themes';
import type { Settings as S } from '../../meta/save';

export interface SettingsProps {
  settings: S;
  version: string;
  onChange: (patch: Partial<S>) => void;
  onBack: () => void;
}

function Toggle(p: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={p.on ? 'true' : 'false'}
      aria-label={p.label}
      class="toggle"
      onClick={p.onToggle}
    >
      <span>{p.label}</span>
      <span class="toggle-state">{p.on ? 'On' : 'Off'}</span>
    </button>
  );
}

/** Settings basics and theme picker (M3); export/import, privacy and credits arrive in M6. */
export function Settings({ settings: s, version, onChange, onBack }: SettingsProps) {
  return (
    <main class="screen settings" data-screen="SETTINGS" data-testid="settings">
      <h2>Settings</h2>
      <nav class="menu">
        <Toggle
          label="Sound"
          on={s.sound}
          onToggle={() => {
            onChange({ sound: !s.sound });
          }}
        />
        <Toggle
          label="Haptics"
          on={s.haptics}
          onToggle={() => {
            onChange({ haptics: !s.haptics });
          }}
        />
        <button
          type="button"
          class="toggle"
          onClick={() => {
            onChange({ aimGuide: s.aimGuide === 'short' ? 'long' : 'short' });
          }}
        >
          Aim guide: {s.aimGuide === 'short' ? 'Short' : 'Long'}
        </button>
        <Toggle
          label="Reduced motion"
          on={s.reducedMotion}
          onToggle={() => {
            onChange({ reducedMotion: !s.reducedMotion });
          }}
        />
        <Toggle
          label="Left-handed HUD"
          on={s.leftHanded}
          onToggle={() => {
            onChange({ leftHanded: !s.leftHanded });
          }}
        />
        <div class="theme-picker" role="radiogroup" aria-label="Theme">
          <span class="theme-label">Theme</span>
          {THEME_IDS.map((id) => {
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
                <span class="theme-swatch" aria-hidden="true">
                  {t.pixi.blockRamp.slice(1, 5).map((c, i) => (
                    <i key={i} style={{ background: `#${c.toString(16).padStart(6, '0')}` }} />
                  ))}
                  <i style={{ background: t.css['--accent'] }} />
                </span>
                <span>{t.name}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onBack}>
          Back
        </button>
      </nav>
      <p class="version">Version {version}</p>
    </main>
  );
}
