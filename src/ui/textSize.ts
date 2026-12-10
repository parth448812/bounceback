// Text size (GDD §10.1, QA-T6-08): menus zoom by uiScale × textScale. Pinch zoom stays off because
// the board is all gestures; this setting, and the iPhone's own Text Size, replace it.
import type { TextSize } from '../meta/save';

export const TEXT_SCALE: Readonly<Record<TextSize, number>> = {
  standard: 1,
  large: 1.15,
  larger: 1.3,
};
/** iOS body text at the default Text Size, in CSS px (`font: -apple-system-body`). */
export const IOS_BODY_PX = 17;
const MAX_TEXT_SCALE = 1.3;

/** The menu text scale: the setting, or the system body size if it asks for more; at most 1.3. */
export function textScale(setting: TextSize, systemBodyPx: number | null): number {
  const sys =
    systemBodyPx !== null && Number.isFinite(systemBodyPx) ? systemBodyPx / IOS_BODY_PX : 1;
  const s = Math.min(MAX_TEXT_SCALE, Math.max(1, TEXT_SCALE[setting], sys));
  return Math.round(s * 100) / 100;
}

/** The next size when the Settings row is pressed. */
export function nextTextSize(t: TextSize): TextSize {
  return t === 'standard' ? 'large' : t === 'large' ? 'larger' : 'standard';
}

export const TEXT_SIZE_NAME: Readonly<Record<TextSize, string>> = {
  standard: 'Standard',
  large: 'Large',
  larger: 'Larger',
};
