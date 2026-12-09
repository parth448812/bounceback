import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { AbilityId } from '../../core/index';
import { ABILITY_BLURB, ABILITY_NAME } from '../abilities';

export interface PreRunProps {
  abilities: readonly AbilityId[];
  selected: AbilityId;
  onStart: (id: AbilityId) => void;
  onBack: () => void;
}

/** Pre-run sheet (GDD §10.1, UI-14): pick the run's ability, then Start. */
export function PreRun({ abilities, selected, onStart, onBack }: PreRunProps) {
  const [pick, setPick] = useState<AbilityId>(selected);
  const chosen = useRef<HTMLButtonElement>(null);
  // Focus the chosen ability, not the first one, so focus never looks like a second pick (UI-35).
  useLayoutEffect(() => {
    chosen.current?.focus();
  }, []);
  return (
    <div class="overlay" data-screen="PRE_RUN" data-testid="pre-run">
      <section class="panel" role="dialog" aria-label="Choose an ability">
        <h2>Choose an ability</h2>
        <div class="menu" role="radiogroup" aria-label="Ability">
          {abilities.map((id) => (
            <button
              type="button"
              key={id}
              ref={id === selected ? chosen : null}
              role="radio"
              aria-label={ABILITY_NAME[id]}
              aria-checked={pick === id ? 'true' : 'false'}
              class={`ability-option${pick === id ? ' on' : ''}`}
              onClick={() => {
                setPick(id);
              }}
            >
              <span class="ability-name">
                {ABILITY_NAME[id]}
                {pick === id && (
                  <span class="ability-check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </span>
              <span class="ability-blurb">{ABILITY_BLURB[id]}</span>
            </button>
          ))}
          <button
            type="button"
            class="primary"
            onClick={() => {
              onStart(pick);
            }}
          >
            Start
          </button>
          <button type="button" onClick={onBack}>
            Back
          </button>
        </div>
      </section>
    </div>
  );
}
