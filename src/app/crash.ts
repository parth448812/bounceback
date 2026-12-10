// Global error handling (Tech Spec §10, ERR-02/03): nothing is ever sent anywhere, only logged.
import { onActivate } from '../input/devices/press';
import { bootFailure, errorBanner } from '../ui/crash';

export { hasWebGL } from '../ui/crash';

/** Show the "Something went wrong" banner (once at a time); returns it. */
export function showErrorBanner(doc: Document, opts: { reload: () => void }): HTMLElement {
  const b = errorBanner(doc);
  if (!b) return doc.querySelector<HTMLElement>('[data-testid="error-banner"]') as HTMLElement;
  onActivate(b.reload, opts.reload);
  onActivate(b.dismiss, () => {
    b.root.remove();
  });
  return b.root;
}

/** Replace the boot intro with the "couldn't start" screen (ERR-03); returns it. */
export function showBootFailure(
  doc: Document,
  opts: { webgl: boolean; reload: () => void },
): HTMLElement {
  const f = bootFailure(doc, opts.webgl);
  onActivate(f.retry, opts.reload);
  return f.root;
}

export interface ErrorHandlerHooks {
  log(msg: string): void;
  /** An uncaught error: the app shows the error banner. */
  onError(): void;
}

/** Chrome reports this when a ResizeObserver callback changes layout; it is harmless. */
const BENIGN = /ResizeObserver loop/;

function describe(x: unknown): string {
  if (x instanceof Error) return x.message;
  return typeof x === 'string' ? x : String(x);
}

/**
 * `error`: log it and show the banner (unless benign). `unhandledrejection`: log only, since a
 * failed promise (a plugin call, audio) rarely leaves the game unusable.
 */
export function installErrorHandlers(target: EventTarget, h: ErrorHandlerHooks): void {
  target.addEventListener('error', (e) => {
    const ev = e as Event & { message?: unknown; error?: unknown };
    const msg = typeof ev.message === 'string' && ev.message ? ev.message : describe(ev.error);
    h.log(`error: ${msg}`);
    if (!BENIGN.test(msg)) h.onError();
  });
  target.addEventListener('unhandledrejection', (e) => {
    h.log(`unhandled rejection: ${describe((e as Event & { reason?: unknown }).reason)}`);
  });
}
