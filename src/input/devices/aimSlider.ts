// VoiceOver fine aim (RULE-AIM-07, QA-T6-06): the Game screen draws a native range input for the
// aim (`data-aim-slider`, value = the aim in degrees, 90 = straight up). A VoiceOver swipe up/down
// adjusts it by its 0.1° step; this device turns that change into an AimNudge intent (ADR 0008),
// so screen-reader aim goes through the same path as the fine-aim bar.
import type { IntentSink } from '../intents';

/** Listen for adjustments of the aim slider under `root`. Returns a detach function. */
export function attachAimSlider(root: HTMLElement, emit: IntentSink): () => void {
  const onInput = (e: Event): void => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !el.hasAttribute('data-aim-slider')) return;
    const prev = Number(el.dataset['aim']);
    const next = Number(el.value);
    if (!Number.isFinite(prev) || !Number.isFinite(next) || prev === next) return;
    // A higher angle is further left; AimNudge turns right for positive degrees.
    el.dataset['aim'] = String(next);
    emit({ t: 'AimNudge', deg: Math.round((prev - next) * 1e6) / 1e6 });
  };
  root.addEventListener('input', onInput);
  return () => {
    root.removeEventListener('input', onInput);
  };
}
