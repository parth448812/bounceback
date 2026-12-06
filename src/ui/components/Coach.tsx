import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { TourStep } from '../tour';

export interface CoachProps {
  steps: readonly TourStep[];
  /** Controlled step (the game coach); the Home tour keeps its own. */
  step?: number;
  /** Modal: blocks the page and takes focus (Home). Otherwise touches pass through (game). */
  modal?: boolean;
  reducedMotion?: boolean;
  /** The last step's button ("Let's play", "Got it"). */
  lastLabel: string;
  /** Finished or skipped; called once. */
  onDone: () => void;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAD = 8;
/** Room the card needs beside its target, else it goes on top of it. */
const CARD_ROOM = 190;
let ids = 0;

function measure(host: HTMLElement | null, selector: string | undefined): Box | null {
  if (!host || !selector) return null;
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const o = host.getBoundingClientRect();
  return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
}

const same = (a: Box | null, b: Box | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    Math.abs(a.x - b.x) < 0.5 &&
    Math.abs(a.y - b.y) < 0.5 &&
    Math.abs(a.w - b.w) < 0.5 &&
    Math.abs(a.h - b.h) < 0.5);

/**
 * First-time tour overlay (GDD §10.1, TOUR-03): a spotlight on the step's target, a pulsing accent
 * ring, an optional ghost finger and a tip card with step dots, Next / last label and Skip tour.
 */
export function Coach(p: CoachProps) {
  const [own, setOwn] = useState(0);
  const i = Math.min(p.step ?? own, p.steps.length - 1);
  const step = p.steps[i];
  const host = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const done = useRef(false);
  const [id] = useState(() => `coach-${++ids}`);
  const [box, setBox] = useState<Box | null>(null);
  const [board, setBoard] = useState<Box | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });

  // Follow the target: measured on each step, on resize and a few times a second (layout can
  // change under the coach, e.g. the safe area arriving late on iOS).
  useLayoutEffect(() => {
    const update = () => {
      const b = measure(host.current, step?.target);
      setBox((old) => (same(old, b) ? old : b));
      const bd = step?.hand ? measure(host.current, '[data-tour="board"]') : null;
      setBoard((old) => (same(old, bd) ? old : bd));
      const h = host.current;
      if (h) {
        const s = { w: h.clientWidth, h: h.clientHeight };
        setSize((old) => (old.w === s.w && old.h === s.h ? old : s));
      }
    };
    update();
    const t = window.setInterval(update, 250);
    window.addEventListener('resize', update);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('resize', update);
    };
  }, [step]);

  useLayoutEffect(() => {
    if (p.modal) primary.current?.focus();
  }, [i, p.modal]);

  if (!step) return null;
  const finish = () => {
    if (done.current) return;
    done.current = true;
    p.onDone();
  };
  const last = i === p.steps.length - 1;
  const showPrimary = last || step.auto !== true;

  // Spotlight hole around the target (round for round targets).
  const spot = box && {
    left: `${box.x - PAD}px`,
    top: `${box.y - PAD}px`,
    width: `${box.w + 2 * PAD}px`,
    height: `${box.h + 2 * PAD}px`,
    borderRadius: Math.abs(box.w - box.h) < 4 ? '50%' : '20px',
  };
  // The card goes below or above the target, whichever has room; else over the target's top.
  let cardPos: Record<string, string> = { top: '50%', transform: 'translateY(-50%)' };
  if (box && size.h > 0) {
    const above = box.y - PAD;
    const below = size.h - (box.y + box.h + PAD);
    if (step.hand || (above < CARD_ROOM && below < CARD_ROOM))
      cardPos = { top: `${Math.max(12, Math.min(box.y, size.h * 0.12))}px` };
    else if (below >= above) cardPos = { top: `${box.y + box.h + PAD + 16}px` };
    else cardPos = { bottom: `${size.h - box.y + PAD + 16}px` };
  }
  // Ghost finger path (screen points inside the coach).
  let hand: Record<string, string> | null = null;
  if (step.hand && box && !p.reducedMotion) {
    // Without a measured board (not laid out yet), aim at the area above the target.
    const bd = board ?? { x: 0, y: 0, w: size.w, h: Math.max(0, box.y) };
    const from =
      step.hand === 'drag-piece'
        ? { x: box.x + box.w / 2, y: box.y + box.h / 2 }
        : { x: bd.x + bd.w / 2, y: bd.y + bd.h * 0.86 };
    const to =
      step.hand === 'drag-piece'
        ? { x: bd.x + bd.w * 0.38, y: bd.y + bd.h * 0.58 }
        : { x: bd.x + bd.w * 0.7, y: bd.y + bd.h * 0.45 };
    hand = {
      left: `${from.x}px`,
      top: `${from.y}px`,
      '--dx': `${to.x - from.x}px`,
      '--dy': `${to.y - from.y}px`,
    };
  }

  return (
    <div
      ref={host}
      class={`coach ${p.modal ? 'modal' : 'passthrough'}${p.reducedMotion ? ' still' : ''}`}
      data-testid="coach"
    >
      {spot ? (
        <div class="coach-spot" style={spot} aria-hidden="true" key={`spot-${i}`}>
          <i class="coach-ring" />
        </div>
      ) : (
        <div class="coach-dim" aria-hidden="true" />
      )}
      {hand && (
        <div
          class={`coach-hand ${step.hand ?? ''}`}
          style={hand}
          aria-hidden="true"
          key={`hand-${i}`}
        >
          <i />
        </div>
      )}
      <div
        class="coach-card"
        role="dialog"
        aria-modal={p.modal ? 'true' : undefined}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        data-pointer-ignore=""
        style={cardPos}
        key={`card-${i}`}
      >
        <div class="coach-dots" role="img" aria-label={`Step ${i + 1} of ${p.steps.length}`}>
          {p.steps.map((_, k) => (
            <i key={k} class={k === i ? 'on' : k < i ? 'past' : ''} />
          ))}
        </div>
        <h3 id={`${id}-title`}>{step.title}</h3>
        <p id={`${id}-text`}>{step.text}</p>
        <div class="coach-actions">
          {!last && (
            <button type="button" class="coach-skip" onClick={finish}>
              Skip tour
            </button>
          )}
          {showPrimary && (
            <button
              type="button"
              class="primary"
              ref={primary}
              onClick={() => {
                if (last) finish();
                else setOwn(i + 1);
              }}
            >
              {last ? p.lastLabel : 'Next'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
