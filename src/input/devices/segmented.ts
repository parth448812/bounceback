// Segmented switches (Tech Spec §7.3, INP-11): drag the thumb of a `[data-segmented]` radio group.
// The only place their raw pointer events are read; picks go through each option's own click.

/** Travel (px) before a press on a switch becomes a drag; less is left to the button's click. */
export const SEGMENT_DRAG_SLOP = 6;
/** Most the thumb can be pulled past the first or last option (rubber band, px). */
export const SEGMENT_RUBBER_PX = 18;
/** Most the thumb stretches along the track at speed (fraction of its width). */
export const SEGMENT_MAX_STRETCH = 0.14;
/** Stretch per unit of finger speed (px/ms). */
const STRETCH_PER_SPEED = 0.07;
/** A release carries the thumb on by this much of its speed (ms): a flick lands one further. */
export const SEGMENT_FLING_MS = 80;
/** A release this long (ms) after the last move is a stop, not a flick. */
const FLING_IDLE_MS = 80;

interface Drag {
  id: number;
  group: HTMLElement;
  options: HTMLElement[];
  x0: number;
  /** Thumb offset (px from the first option's centre) when pressed: where the finger landed. */
  base: number;
  dragging: boolean;
  index: number;
  /** Thumb offset now, before the rubber band. */
  pos: number;
  /** Smoothed finger speed (px/ms) and the last move's time. */
  v: number;
  t: number;
}

const centre = (el: HTMLElement): number => {
  const r = el.getBoundingClientRect();
  return r.left + r.width / 2;
};

/** Past an end the thumb follows less and less, up to SEGMENT_RUBBER_PX. */
const rubber = (over: number): number =>
  (over * SEGMENT_RUBBER_PX) / (Math.abs(over) + SEGMENT_RUBBER_PX);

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

  /** Range of thumb offsets, and the option nearest an offset. */
  const span = (d: Drag): number =>
    centre(d.options[d.options.length - 1] as HTMLElement) - centre(d.options[0] as HTMLElement);
  const nearest = (d: Drag, offset: number): number => {
    const x = centre(d.options[0] as HTMLElement) + offset;
    let best = 0;
    let bestDist = Infinity;
    d.options.forEach((o, i) => {
      const dist = Math.abs(centre(o) - x);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    return best;
  };
  const pick = (d: Drag, i: number): void => {
    if (i === d.index) return;
    d.index = i;
    d.options[i]?.click();
  };

  const onDown = (e: PointerEvent): void => {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const group = e.target instanceof Element ? e.target.closest('[data-segmented]') : null;
    if (!(group instanceof HTMLElement)) return;
    const options = [...group.querySelectorAll<HTMLElement>('[role="radio"]')];
    if (options.length < 2) return;
    const checked = options.findIndex((o) => o.getAttribute('aria-checked') === 'true');
    // The thumb starts under the option the finger landed on, and keeps that grab point.
    const pressed = options.findIndex((o) => e.target instanceof Node && o.contains(e.target));
    const from = options[pressed >= 0 ? pressed : Math.max(0, checked)] as HTMLElement;
    const base = centre(from) - centre(options[0] as HTMLElement);
    drag = {
      id: e.pointerId,
      group,
      options,
      x0: e.clientX,
      base,
      dragging: false,
      index: checked,
      pos: base,
      v: 0,
      t: e.timeStamp,
    };
  };

  const onMove = (e: PointerEvent): void => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0;
    if (!d.dragging) {
      if (Math.abs(dx) <= SEGMENT_DRAG_SLOP) return;
      d.dragging = true;
      d.group.setAttribute('data-dragging', '');
    }
    const pos = d.base + dx;
    const dt = Math.min(100, Math.max(4, e.timeStamp - d.t));
    d.v = 0.6 * ((pos - d.pos) / dt) + 0.4 * d.v;
    d.pos = pos;
    d.t = e.timeStamp;
    const max = span(d);
    const shown = pos < 0 ? rubber(pos) : pos > max ? max + rubber(pos - max) : pos;
    d.group.style.setProperty('--seg-drag', `${Math.round(shown)}px`);
    const stretch = 1 + Math.min(SEGMENT_MAX_STRETCH, Math.abs(d.v) * STRETCH_PER_SPEED);
    d.group.style.setProperty('--seg-stretch', stretch.toFixed(3));
    pick(d, nearest(d, Math.min(max, Math.max(0, pos))));
  };

  const onUp = (e: PointerEvent): void => {
    const d = drag;
    if (!d || e.pointerId !== d.id) return;
    drag = null;
    if (!d.dragging) return;
    // A flick carries on; a stop lands where the finger left the thumb.
    const v = e.type === 'pointerup' && e.timeStamp - d.t <= FLING_IDLE_MS ? d.v : 0;
    const max = span(d);
    pick(d, nearest(d, Math.min(max, Math.max(0, d.pos + v * SEGMENT_FLING_MS))));
    d.group.removeAttribute('data-dragging');
    d.group.style.removeProperty('--seg-drag');
    d.group.style.removeProperty('--seg-stretch');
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
