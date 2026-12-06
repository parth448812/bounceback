import { describe, expect, it, vi } from 'vitest';
import { runTransition, type TransitionDoc } from './transition';

describe('screen transitions (GDD §10.1)', () => {
  it('UI-15 uses startViewTransition when available and motion is on, else applies directly', async () => {
    const update = vi.fn(() => Promise.resolve());
    const start = vi.fn((cb: () => Promise<void>) => {
      void cb();
      return { finished: Promise.resolve() };
    });
    const withApi: TransitionDoc = { startViewTransition: start, documentElement: { dataset: {} } };
    runTransition(withApi, false, update);
    expect(start).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledOnce();

    update.mockClear();
    start.mockClear();
    runTransition(withApi, true, update);
    expect(start).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledOnce();

    update.mockClear();
    runTransition({ documentElement: { dataset: {} } }, false, update);
    expect(update).toHaveBeenCalledOnce();
  });

  it('UI-15 marks <html> data-transitioning until the transition finishes', async () => {
    let finish: () => void = () => undefined;
    const finished = new Promise<void>((r) => {
      finish = r;
    });
    const doc: TransitionDoc = {
      documentElement: { dataset: {} },
      startViewTransition: (cb) => {
        void cb();
        return { finished };
      },
    };
    runTransition(doc, false, () => Promise.resolve());
    expect(doc.documentElement.dataset['transitioning']).toBe('1');
    finish();
    await finished;
    await Promise.resolve();
    expect(doc.documentElement.dataset['transitioning']).toBeUndefined();
  });
});
