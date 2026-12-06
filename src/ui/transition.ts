// Animated screen changes (GDD §10.1, Tech Spec §7.5) via the View Transitions API when present.

export interface TransitionDoc {
  startViewTransition?: (update: () => Promise<void>) => { finished: Promise<unknown> };
  documentElement: { dataset: Record<string, string | undefined> };
}

/**
 * Apply `update` (which resolves once the new screen is on screen) inside a view transition, or
 * directly when Reduced motion is on or the API is missing.
 */
export function runTransition(
  doc: TransitionDoc,
  reducedMotion: boolean,
  update: () => Promise<void>,
): void {
  const start = doc.startViewTransition;
  if (reducedMotion || !start) {
    void update();
    return;
  }
  const ds = doc.documentElement.dataset;
  ds['transitioning'] = '1';
  const t = start.call(doc, update);
  const done = () => {
    delete ds['transitioning'];
  };
  t.finished.then(done, done);
}
