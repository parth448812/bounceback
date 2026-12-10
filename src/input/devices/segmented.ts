// Segmented switches (Tech Spec §7.3, INP-11): drag the thumb of a `[data-segmented]` radio group.
// The only place their raw pointer events are read; picks go through each option's own click.

/** Travel (px) before a press on a switch becomes a drag; less is left to the button's click. */
export const SEGMENT_DRAG_SLOP = 6;

interface Drag {
  id: number;
  group: HTMLElement;
  options: HTMLElement[];
  x0: number;
  dragging: boolean;
  index: number;
}

const centre = (el: HTMLElement): number => {
  const r = el.getBoundingClientRect();
  return r.left + r.width / 2;
};

/** Wire drag-to-pick on every `[data-segmented]` group under `root`. Returns a detach function. */
export function attachSegmentedDrag(root: HTMLElement): () => void {
  let drag: Drag | null = null;

  const swallowClick = (group: HTMLElement): void => {
    const stop = (e: Event): void => {
      e.stopPropagation();
      e.preventDefault();
    };
    group.addEventListener('click', stop, { capture: true, once: true });
    // The browser's click follows pointerup at once; never eat a later, real one.
    setTimeout(() => {
      group.removeEventListener('click', stop, { capture: true });
    }, 0);
  };

  const onDown = (e: PointerEvent): void => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const group = e.target instanceof Element ? e.target.closest('[data-segmented]') : null;
    if (!(group instanceof HTMLElement)) return;
    const options = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
    if (options.length < 2) return;
    const checked = options.findIndex((o) => o.getAttribute('aria-checked') === 'true');
    drag = { id: e.pointerId, group, options, x0: e.clientX, dragging: false, index: checked };
  };

  const onMove = (e: PointerEvent): void => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.dragging) {
      if (Math.abs(e.clientX - d.x0) <= SEGMENT_DRAG_SLOP) return;
      d.dragging = true;
      d.group.setAttribute('data-dragging', '');
    }
    const first = centre(d.options[0] as HTMLElement);
    const last = centre(d.options[d.options.length - 1] as HTMLElement);
    const x = Math.min(last, Math.max(first, e.clientX));
    d.group.style.setProperty('--seg-drag', `${Math.round(x - first)}px`);
    let best = 0;
    let bestDist = Infinity;
    d.options.forEach((o, i) => {
      const dist = Math.abs(centre(o) - x);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    if (best !== d.index) {
      d.index = best;
      d.options[best]?.click();
    }
  };

  const onUp = (e: PointerEvent): void => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    drag = null;
    if (!d.dragging) return;
    d.group.removeAttribute('data-dragging');
    d.group.style.removeProperty('--seg-drag');
    swallowClick(d.group);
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
