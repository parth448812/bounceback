import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BUILTIN_THEMES, SHOP_THEMES, THEMES, type ThemeId } from '../../content/themes';
import type { ImportError } from '../../meta/exportCode';
import type { Settings as S } from '../../meta/save';
import { focusFirst } from '../focus';

export interface SettingsProps {
  settings: S;
  version: string;
  /** Owned cosmetics: bought shop themes join the theme picker. */
  owned: readonly string[];
  exportCode: () => string;
  /** Import a pasted code; null on success. */
  onImport: (code: string) => ImportError | null;
  onReset: () => void;
  onChange: (patch: Partial<S>) => void;
  onBack: () => void;
}

/** What a refused import says (GDD §10.1). */
export const IMPORT_MESSAGES: Readonly<Record<ImportError, string>> = {
  CRC: "That code is damaged. Check it's complete.",
  PREFIX: "That isn't a Bounceback save code.",
  VERSION: 'That code is from a newer version of the game.',
  SCHEMA: 'That save is invalid.',
};

type Page = 'main' | 'export' | 'import' | 'privacy' | 'credits';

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

function SubPage(p: { title: string; onBack: () => void; children: preact.ComponentChildren }) {
  return (
    <main class="screen settings sub-page" data-screen="SETTINGS" data-testid="settings">
      <h2>{p.title}</h2>
      <div class="sub-body">{p.children}</div>
      <nav class="menu">
        <button type="button" onClick={p.onBack}>
          Back
        </button>
      </nav>
    </main>
  );
}

function ExportPage(p: { code: string; onBack: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <SubPage title="Export save" onBack={p.onBack}>
      <p class="sub">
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
    </SubPage>
  );
}

function ImportPage(p: { onImport: (code: string) => ImportError | null; onBack: () => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <SubPage title="Import save" onBack={p.onBack}>
      <p class="sub">Paste a save code. It replaces your current progress.</p>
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
  if (page === 'export') return <ExportPage code={p.exportCode()} onBack={back} />;
  if (page === 'import') return <ImportPage onImport={p.onImport} onBack={back} />;
  if (page === 'privacy')
    return (
      <SubPage title="Privacy" onBack={back}>
        <p>Bounceback does not collect, store, transmit, or share any personal data.</p>
        <ul class="plain-list">
          <li>No accounts, no sign-in.</li>
          <li>No internet use. Everything is in the app.</li>
          <li>No analytics, tracking, or ads.</li>
          <li>Your progress stays on this device. Deleting the app deletes it.</li>
          <li>Export save makes a text code that goes only where you paste it.</li>
        </ul>
      </SubPage>
    );
  if (page === 'credits')
    return (
      <SubPage title="Credits" onBack={back}>
        <p>Design and development by Parth Patel.</p>
        <p class="sub">
          Built with PixiJS, Preact, Capacitor and fflate (all MIT). Thanks to everyone who
          playtested.
        </p>
        <p class="sub">© 2026 Parth Patel. MIT licensed.</p>
      </SubPage>
    );

  const themes: ThemeId[] = [
    ...BUILTIN_THEMES,
    ...SHOP_THEMES.filter((t) => p.owned.includes(`theme.${t}`)),
  ];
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
        <span class="group-label">Save</span>
        <button
          type="button"
          onClick={() => {
            setPage('export');
          }}
        >
          Export save
        </button>
        <button
          type="button"
          onClick={() => {
            setPage('import');
          }}
        >
          Import save
        </button>
        {resetStep === 0 && (
          <button
            type="button"
            class="danger-outline"
            onClick={() => {
              setResetStep(1);
            }}
          >
            Reset progress
          </button>
        )}
        {resetStep > 0 && (
          <div class="confirm" role="group" aria-label="Reset progress">
            <p>
              {resetStep === 1
                ? 'Reset all progress? Coins, levels, items and stats will be erased.'
                : "This can't be undone. Settings are kept."}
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
        <span class="group-label">About</span>
        <button
          type="button"
          onClick={() => {
            setPage('privacy');
          }}
        >
          Privacy
        </button>
        <button
          type="button"
          onClick={() => {
            setPage('credits');
          }}
        >
          Credits
        </button>
        <button type="button" onClick={p.onBack}>
          Back
        </button>
      </nav>
      <p class="version">Version {p.version}</p>
    </main>
  );
}
