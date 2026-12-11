// Tilt cards (Tech Spec §7.3, INP-17): drag a `[data-tilt]` element (the Credits creator card) to tilt it.
// The only place their raw pointer events are read; a tap is left to the element's own click.

/** Travel (px) before a press on a card becomes a tilt drag; less is left to the button's click. */
export const TILT_DRAG_SLOP = 6;
/** Most the card tilts each way (degrees). */
export const TILT_MAX_DEG = 18;

const clampDeg = (v: number): number => Math.max(-TILT_MAX_DEG, Math.min(TILT_MAX_DEG, v));

/** Finger travel (px) → card tilt (deg): x = rotateX (drag up tips the top away), y = rotateY. */
export function tiltFor(dx: number, dy: number): { x: number; y: number } {
  return { x: clampDeg(-dy / 6) + 0, y: clampDeg(dx / 5) + 0 };
}

interface Drag {
  id: number;
  card: HTMLElement;
  x0: number;
  y0: number;
  dragging: boolean;
}

const reducedMotion = (): boolean =>
  document.documentElement.classList.contains('reduce-motion') ||
  (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/** Wire drag-to-tilt on every `[data-tilt]` element under `root`. Returns a detach function. */
export function attachTiltDrag(root: HTMLElement): () => void {
  let drag: Drag | null = null;

  const swallowClick = (card: HTMLElement): void => {
    const stop = (e: Event): void => {
      e.stopPropagation();
      e.preventDefault();
    };
    card.addEventListener('click', stop, { capture: true, once: true });
    // The browser's click follows pointerup at once; never eat a later, real one.
    setTimeout(() => {
      card.removeEventListener('click', stop, { capture: true });
    }, 0);
  };

  const onDown = (e: PointerEvent): void => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const card = e.target instanceof Element ? e.target.closest('[data-tilt]') : null;
    if (!(card instanceof HTMLElement) || reducedMotion()) return;
    drag = { id: e.pointerId, card, x0: e.clientX, y0: e.clientY, dragging: false };
  };

  const onMove = (e: PointerEvent): void => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    if (!d.dragging) {
      if (Math.hypot(dx, dy) <= TILT_DRAG_SLOP) return;
      d.dragging = true;
      d.card.setAttribute('data-tilting', '');
    }
    const t = tiltFor(dx, dy);
    d.card.style.setProperty('--tilt-x', `${Math.round(t.x * 10) / 10}deg`);
    d.card.style.setProperty('--tilt-y', `${Math.round(t.y * 10) / 10}deg`);
  };

  const onUp = (e: PointerEvent): void => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    drag = null;
    if (!d.dragging) return;
    d.card.removeAttribute('data-tilting');
    d.card.style.removeProperty('--tilt-x');
    d.card.style.removeProperty('--tilt-y');
    swallowClick(d.card);
  };

  root.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  return () => {
    root.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  };
}
