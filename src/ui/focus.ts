// Roving-tabindex focus manager for menus (Tech Spec §7.4, ADR 0008). Driven by Nav/Select intents
// from the input devices; it never reads raw keys itself.
export type NavDirection = 'up' | 'down' | 'left' | 'right';

const FOCUSABLE = 'button:not([disabled]), [data-focusable]';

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

/** Move focus to the previous (up/left) or next (down/right) control, wrapping around. */
export function navigate(root: Element, dir: NavDirection): void {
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
