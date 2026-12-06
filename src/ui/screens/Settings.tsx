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

/** Settings basics (M3); export/import, theme, privacy and credits arrive in M6. */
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
        <button type="button" onClick={onBack}>
          Back
        </button>
      </nav>
      <p class="version">Version {version}</p>
    </main>
  );
}
