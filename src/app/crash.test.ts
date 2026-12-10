// @vitest-environment happy-dom
// Crash resilience (QA batch 5, Tech Spec §10): loop errors, global handlers, boot failure.
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeClock } from '../../tests/support/fakes';
import { stateHash } from '../core/index';
import { SaveStore, defaultSave } from '../meta/save';
import { createFakePlatform } from '../platform/fake';
import { showBootFailure, showErrorBanner } from '../ui/crash';
import { AppController } from './app';
import { installErrorHandlers } from './crash';

const fail = (): never => {
  throw new Error('missing');
};

function setup(dev: boolean) {
  const clock = new FakeClock(Date.UTC(2026, 11, 10));
  const platform = createFakePlatform({ clock, seed: 42 });
  const store = new SaveStore(platform.storage, clock, defaultSave('2026-12-10T00:00:00.000Z'));
  const logs: string[] = [];
  const app = new AppController({ platform, store, dev, log: (m) => logs.push(m) });
  app.boot();
  return { app, store, clock, logs };
}

beforeEach(() => {
  document.body.innerHTML = '<div id="app"></div><div id="boot-intro"></div>';
  document.documentElement.dataset['intro'] = 'play';
});

describe('crash resilience (Tech Spec §10)', () => {
  it('ERR-02 uncaught errors and unhandled rejections are logged; an uncaught error shows the error banner', () => {
    const target = new EventTarget();
    const logs: string[] = [];
    let shown = 0;
    installErrorHandlers(target, {
      log: (m) => logs.push(m),
      onError: () => {
        shown++;
      },
    });
    const err = new Event('error') as Event & { message: string; error: unknown };
    err.message = 'boom';
    err.error = new Error('boom');
    target.dispatchEvent(err);
    const rej = new Event('unhandledrejection') as Event & { reason: unknown };
    rej.reason = new Error('plugin missing');
    target.dispatchEvent(rej);
    // Chrome's benign ResizeObserver notice is logged but shows nothing.
    const ro = new Event('error') as Event & { message: string };
    ro.message = 'ResizeObserver loop completed with undelivered notifications.';
    target.dispatchEvent(ro);
    expect(logs).toEqual([
      'error: boom',
      'unhandled rejection: plugin missing',
      'error: ResizeObserver loop completed with undelivered notifications.',
    ]);
    expect(shown).toBe(1);
  });

  it('ERR-02 the error banner offers Reload and Dismiss, and shows once at a time', () => {
    let reloads = 0;
    const b = showErrorBanner(document, {
      reload: () => {
        reloads++;
      },
    });
    expect(showErrorBanner(document, { reload: () => undefined })).toBe(b);
    expect(document.querySelectorAll('[data-testid="error-banner"]').length).toBe(1);
    expect(b.getAttribute('role')).toBe('alert');
    expect(b.textContent).toContain('Something went wrong');
    const [reload, dismiss] = [...b.querySelectorAll('button')];
    reload?.click();
    expect(reloads).toBe(1);
    dismiss?.click();
    expect(document.querySelector('[data-testid="error-banner"]')).toBeNull();
  });

  it('ERR-03 a failed boot replaces the intro with a fallback screen that says why and can retry', () => {
    let reloads = 0;
    const el = showBootFailure(document, {
      webgl: false,
      reload: () => {
        reloads++;
      },
    });
    expect(document.getElementById('boot-intro')).toBeNull();
    expect(document.documentElement.dataset['intro']).toBeUndefined();
    expect(el.dataset['testid']).toBe('boot-failure');
    expect(el.textContent).toContain("couldn't start");
    expect(el.textContent).toContain('WebGL');
    el.querySelector('button')?.click();
    expect(reloads).toBe(1);
    // Without a WebGL problem the text is generic.
    document.body.innerHTML = '';
    const other = showBootFailure(document, { webgl: true, reload: () => undefined });
    expect(other.textContent).not.toContain('WebGL');
    expect(document.querySelectorAll('[data-testid="boot-failure"]').length).toBe(1);
  });

  it('ERR-04 prod: a frame error restores the last turn with "Turn reset"; three in 5 s give up', () => {
    const { app, clock, logs } = setup(false);
    app.startEndless();
    const s = app.session ?? fail();
    const start = stateHash(s.run);
    s.input.handle({ t: 'Fire' });
    s.step();
    expect(app.frameError(new Error('renderer hiccup'))).toBe(true);
    const r = app.session?.run ?? fail();
    expect(r.state.phase).toBe('AIMING');
    expect(stateHash(r)).toBe(start);
    expect(app.view().toast).toBe('Turn reset');
    expect(logs.some((l) => l.includes('renderer hiccup'))).toBe(true);
    clock.advance(1000);
    expect(app.frameError(new Error('again'))).toBe(true);
    clock.advance(1000);
    expect(app.frameError(new Error('and again'))).toBe(false);
    // Spaced out, errors keep being recovered.
    clock.advance(10_000);
    expect(app.frameError(new Error('later'))).toBe(true);
  });

  it('ERR-04 dev: a frame error is not swallowed (the banner shows at once)', () => {
    const { app } = setup(true);
    app.startEndless();
    expect(app.frameError(new Error('bug'))).toBe(false);
  });
});
