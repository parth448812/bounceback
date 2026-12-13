import { useEffect, useState } from 'preact/hooks';
import { ABILITY_BLURB, ABILITY_NAME } from '../abilities';
import type { HudView } from '../model';
import { Tray } from '../components/Tray';
import { RewindGlyph } from '../components/Rewind';

export interface GameProps {
  hud: HudView;
  leftHanded: boolean;
  /** Reduced motion: the danger vignette stays steady. */
  reducedMotion?: boolean;
  onPause: () => void;
  onTurbo: () => void;
  onRecall: () => void;
  onAbility: () => void;
  /** Buy the ability with coins while it isn't charged (RULE-ABL-05). */
  onBuyAbility?: () => void;
  /** Fire the current aim (after fine-tuning it on the aim bar). */
  onFire?: () => void;
  /** Turn 1 swap tag: restart the run with the next unlocked ability (RULE-ABL-01). */
  onSwapAbility?: () => void;
  /** Pay to take back the last shot (RULE-TURN-08); called once the confirm card says yes. */
  onRewind?: (() => void) | undefined;
}

/**
 * One callout over the ability button saying what it does now (RULE-ABL-01/06, UI-42): armed,
 * then ready, then (turn 1) the swap tag. Nothing while it charges or balls fly.
 */
function AbilityCallout({ hud, onSwap }: { hud: HudView; onSwap?: (() => void) | undefined }) {
  const a = hud.ability;
  if (hud.resolving) return null;
  const name = ABILITY_NAME[a.id];
  const blurb = ABILITY_BLURB[a.id];
  if (a.armed)
    return (
      <div class="ability-callout armed" data-testid="ability-callout" role="status">
        <b>{name} on</b> · {blurb}
      </div>
    );
  if (a.charge >= a.cap)
    return (
      <div class="ability-callout ready" data-testid="ability-callout" role="status">
        <b>{name} ready</b> · tap: {blurb}
      </div>
    );
  if (hud.canSwapAbility === true)
    return (
      <button
        type="button"
        class="ability-swap"
        data-testid="ability-callout"
        data-pointer-ignore=""
        aria-label={`Swap ability, now ${name}`}
        onClick={onSwap}
      >
        <b>⇄ {name}</b>
        <small>tap to swap</small>
      </button>
    );
  return null;
}

/** How VoiceOver reads the aim (UI-51): the angle, then which way from straight up. */
export function aimValueText(deg: number): string {
  const off = Math.round((deg - 90) * 10) / 10;
  const side =
    off === 0
      ? 'straight up'
      : `${Math.abs(off).toFixed(1)} ${off < 0 ? 'right' : 'left'} of straight up`;
  return `${deg.toFixed(1)} degrees, ${side}`;
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** Rewind confirm card over the tray (RULE-TURN-08): one stray tap on the chip never spends. */
function RewindConfirm({
  offer,
  wallet,
  onCancel,
  onRewind,
}: {
  offer: { price: number; turn: number };
  wallet: number;
  onCancel: () => void;
  onRewind: () => void;
}) {
  const short = offer.price - wallet;
  const title = `Rewind to turn ${offer.turn}?`;
  return (
    <div class="rewind-confirm" role="dialog" aria-label={title} data-pointer-ignore="">
      <h3>{title}</h3>
      <p>Board, balls and your piece go back to before your last shot.</p>
      <div class="rewind-actions">
        <button type="button" class="ghost" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          class="primary rewind-pay"
          aria-label={`Rewind · ${offer.price} coins`}
          disabled={short > 0}
          onClick={onRewind}
        >
          <RewindGlyph />
          <span>Rewind</span>
          <span class="price">
            <i class="coin-dot" aria-hidden="true" />
            {offer.price}
          </span>
        </button>
      </div>
      {short > 0 && <small class="rewind-short">Need {short} more</small>}
    </div>
  );
}

const RING_R = 21;
const RING_LEN = 2 * Math.PI * RING_R;

/** Ability button with its meter ring (GDD §10.1, RULE-ABL-03, UI-13). */
function AbilityButton({ hud, onAbility }: { hud: HudView; onAbility: () => void }) {
  const a = hud.ability;
  const name = ABILITY_NAME[a.id];
  const full = a.charge >= a.cap;
  const pct = Math.floor((100 * Math.min(a.charge, a.cap)) / a.cap);
  const label = a.armed ? `${name} armed` : full ? `${name} ready` : `${name}, ${pct}% charged`;
  const state = a.armed ? ' armed' : full ? ' ready' : '';
  return (
    <button
      type="button"
      class={`ability-btn${state}`}
      aria-label={label}
      disabled={!full || a.armed || hud.resolving}
      onClick={onAbility}
    >
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r={RING_R} class="meter-track" />
        <circle
          cx="24"
          cy="24"
          r={RING_R}
          class="meter-fill"
          data-testid="meter-ring"
          stroke-dasharray={`${(RING_LEN * (a.armed ? 1 : pct / 100)).toFixed(1)} ${RING_LEN.toFixed(1)}`}
          transform="rotate(-90 24 24)"
        />
        <text x="24" y="29" text-anchor="middle" class="ability-glyph">
          {a.id === 'powerShot' ? '×3' : a.id === 'shockwave' ? '≋' : '➶'}
        </text>
      </svg>
    </button>
  );
}

/**
 * The DOM layer over the board (ADR 0006): top HUD, piece tray, bottom bar. Positions come from
 * render/layout via CSS variables; the board itself is the Pixi canvas underneath.
 */
export function Game({
  hud,
  leftHanded,
  reducedMotion = false,
  onPause,
  onTurbo,
  onRecall,
  onAbility,
  onBuyAbility,
  onFire,
  onSwapAbility,
  onRewind,
}: GameProps) {
  const a = hud.ability;
  const aim = Math.round((hud.aimDeg ?? 90) * 10) / 10;
  const price = hud.abilityPrice ?? null;
  // On turn 1 the swap tag takes the buy chip's place (RULE-ABL-01).
  const canBuy =
    price !== null && !hud.resolving && !a.armed && a.charge < a.cap && hud.canSwapAbility !== true;
  const rewind = hud.resolving ? null : (hud.rewind ?? null);
  const [asking, setAsking] = useState(false);
  // The card closes when the offer goes (a shot, a rewind, an ability armed).
  useEffect(() => {
    if (!rewind) setAsking(false);
  }, [rewind]);
  const cls = `game${leftHanded ? ' left-handed' : ''}${hud.danger ? ' danger' : ''}${reducedMotion ? ' still' : ''}`;
  return (
    <div class={cls} data-screen="GAME" data-testid="game">
      {/* The board's frame (Pixi draws it): a target for the first-time coach. */}
      <div class="board-frame" data-tour="board" aria-hidden="true" />
      {hud.danger && (
        <>
          <div class="danger-vignette" aria-hidden="true" />
          <div class="danger-banner" role="alert">
            Danger! Clear the bottom row
          </div>
        </>
      )}
      {hud.lastShotDeg != null && !reducedMotion && (
        // "⟲ Turn n" pops over the board once after a rewind, then fades (RULE-TURN-08).
        <div class="rewind-stamp" key={hud.turn} aria-hidden="true">
          <RewindGlyph /> Turn {hud.turn}
        </div>
      )}
      {asking && rewind && (
        <RewindConfirm
          offer={rewind}
          wallet={hud.wallet ?? 0}
          onCancel={() => {
            setAsking(false);
          }}
          onRewind={() => {
            setAsking(false);
            onRewind?.();
          }}
        />
      )}
      <header class="hud" data-testid="hud">
        <button type="button" class="icon" aria-label="Pause" onClick={onPause}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        </button>
        {/* VoiceOver hears each new turn (NFR-08, UI-29). */}
        <div class="hud-title" data-testid="turn" aria-live="polite">
          {hud.level === null ? 'Endless' : `Level ${hud.level}`} · Turn {hud.turn}
        </div>
        {/* Coins earned this run, not the wallet (QA-T6-10): hence the plus sign. */}
        <div class="hud-coins" data-testid="hud-coins">
          <i class="coin-dot" aria-hidden="true" />+{hud.coins}
          <span class="sr-only"> {plural(hud.coins, 'coin', 'coins')} this run</span>
        </div>
        <div class="hud-balls" data-testid="hud-balls">
          <span aria-hidden="true">●&nbsp;</span>
          {hud.balls}
          <span class="sr-only"> {plural(hud.balls, 'ball', 'balls')}</span>
        </div>
      </header>
      <section class="tray-area" data-testid="tray-area" aria-label="Pieces">
        {hud.placing && hud.portalExit ? (
          <div class="tray-hint" role="status">
            Now tap a cell for the exit
          </div>
        ) : (
          <Tray queue={hud.queue} active={!hud.resolving} />
        )}
      </section>
      <footer class="bottom-bar" data-testid="bottom-bar">
        <div class="bar-side">
          <AbilityButton hud={hud} onAbility={onAbility} />
          <AbilityCallout hud={hud} onSwap={onSwapAbility} />
          {canBuy &&
            (hud.freeAbility === true ? (
              // A stored free power-up from the daily streak (DLY-03): costs nothing.
              <button
                type="button"
                class="buy-ability free"
                aria-label={`Use free power-up: ${ABILITY_NAME[a.id]}`}
                onClick={onBuyAbility}
              >
                Free
              </button>
            ) : (
              <button
                type="button"
                class="buy-ability"
                aria-label={`Buy ${ABILITY_NAME[a.id]} for ${price} coins`}
                disabled={(hud.wallet ?? 0) < price}
                onClick={onBuyAbility}
              >
                <i class="coin-dot" aria-hidden="true" />
                {price}
              </button>
            ))}
          {rewind && (
            <button
              type="button"
              class={`rewind-chip${asking ? ' on' : ''}`}
              aria-label={`Rewind to turn ${rewind.turn} for ${rewind.price} coins`}
              aria-expanded={asking ? 'true' : 'false'}
              onClick={() => {
                setAsking(!asking);
              }}
            >
              <RewindGlyph />
              <small>
                <i class="coin-dot" aria-hidden="true" />
                {rewind.price}
              </small>
            </button>
          )}
        </div>
        {!hud.resolving && (
          // Fine aim (RULE-AIM-07): the pointer device reads drags and taps here; this only draws
          // the scrubber. Its ruler slides with the aim so even a 0.1° turn visibly moves.
          <div
            class="aim-bar"
            data-testid="aim-bar"
            aria-hidden="true"
            style={{ '--aim': (hud.aimDeg ?? 90).toFixed(2) }}
          >
            <i class="aim-ruler" />
            <i class="aim-needle" />
            <b class="aim-chev left">‹</b>
            <span class="aim-read">
              {/* After a rewind the label names the shot taken back (RULE-TURN-08). */}
              {hud.lastShotDeg != null ? (
                <small class="aim-last">Last {hud.lastShotDeg.toFixed(1)}°</small>
              ) : (
                <small>Fine aim</small>
              )}
              {hud.aimDeg == null ? '–' : `${hud.aimDeg.toFixed(1)}°`}
            </span>
            <b class="aim-chev right">›</b>
          </div>
        )}
        {!hud.resolving && (
          // VoiceOver's way to fine-aim (UI-51): swipe up/down turns 0.1°. Visually hidden and out
          // of the pointer's way; input/devices/aimSlider.ts turns a change into AimNudge.
          <input
            type="range"
            class="sr-only aim-slider"
            data-testid="aim-slider"
            data-aim-slider=""
            data-aim={String(aim)}
            min={8}
            max={172}
            step={0.1}
            value={aim}
            aria-label="Aim"
            aria-valuetext={aimValueText(aim)}
            tabIndex={-1}
          />
        )}
        <div class="bar-side bar-actions">
          {!hud.resolving && (
            <button type="button" class="pill fire-btn" aria-label="Fire" onClick={onFire}>
              Fire
            </button>
          )}
          {hud.resolving && (
            <button
              type="button"
              class={`pill${hud.turbo ? ' on' : ''}`}
              aria-pressed={hud.turbo ? 'true' : 'false'}
              aria-label="Fast-forward"
              onClick={onTurbo}
            >
              ▶▶
            </button>
          )}
          {hud.resolving && hud.canRecall && (
            <button type="button" class="pill" aria-label="Recall" onClick={onRecall}>
              ⤓ Recall
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
