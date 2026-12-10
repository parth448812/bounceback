// Roving-tabindex focus manager for menus (Tech Spec §7.4, ADR 0008). Driven by Nav/Select intents
// from the input devices; it never reads raw keys itself.
export type NavDirection = 'up' | 'down' | 'left' | 'right';

// Sliders, text fields and links count too (QA-T6-07): TV remotes and iPad keyboards reach them.
const FOCUSABLE = [
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  'a[href]',
  '[data-focusable]',
].join(', ');

export function focusables(root: Element): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.closest('[inert]') && el.getAttribute('aria-hidden') !== 'true',
  );
}

function setRoving(items: HTMLElement[], current: HTMLElement): void {
  for (const el of items) el.tabIndex = el === current ? 0 : -1;
}

/** Focus the screen's preferred control (`data-autofocus`, UI-49), else its first one. */
export function focusFirst(root: Element): void {
  const items = focusables(root);
  const first = items.find((el) => el.hasAttribute('data-autofocus')) ?? items[0];
  if (!first) return;
  setRoving(items, first);
  first.focus();
}

/** Step a range input by one step and tell its owner, as a drag would (UI-52). */
function stepRange(el: HTMLInputElement, sign: 1 | -1): void {
  const step = Number(el.step) || 1;
  const min = el.min === '' ? 0 : Number(el.min);
  const max = el.max === '' ? 100 : Number(el.max);
  const next = Math.min(max, Math.max(min, Number(el.value) + sign * step));
  if (next === Number(el.value)) return;
  el.value = String(Math.round(next * 1e6) / 1e6);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Move focus to the previous (up/left) or next (down/right) control, wrapping around. Left/right
 * on a focused slider step its value instead (UI-52).
 */
export function navigate(root: Element, dir: NavDirection): void {
  const active = document.activeElement;
  if (
    (dir === 'left' || dir === 'right') &&
    active instanceof HTMLInputElement &&
    active.type === 'range' &&
    root.contains(active)
  ) {
    stepRange(active, dir === 'right' ? 1 : -1);
    return;
  }
  const items = focusables(root);
  if (items.length === 0) return;
  const i = items.indexOf(document.activeElement as HTMLElement);
  const step = dir === 'up' || dir === 'left' ? -1 : 1;
  const next = i < 0 ? 0 : (i + step + items.length) % items.length;
  const el = items[next];
  if (!el) return;
  setRoving(items, el);
  el.focus();
}

export function selectFocused(root: Element): void {
  const el = document.activeElement;
  if (el instanceof HTMLElement && root.contains(el)) el.click();
}
