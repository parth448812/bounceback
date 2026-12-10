// Error surfaces in plain DOM (no Preact, no Pixi): they must work when either is what broke.
// ERR-02 banner and ERR-03 boot failure screen (GDD §10.1 Interruptions, Tech Spec §10).

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Whether this browser can give the renderer a WebGL context. */
export function hasWebGL(doc: Document): boolean {
  try {
    const c = doc.createElement('canvas');
    return (c.getContext('webgl2') ?? c.getContext('webgl')) !== null;
  } catch {
    return false;
  }
}

/**
 * "Something went wrong" banner with Reload and Dismiss (the caller wires the buttons); null when
 * one is already showing, so there is only one at a time.
 */
export function errorBanner(
  doc: Document,
): { root: HTMLElement; reload: HTMLButtonElement; dismiss: HTMLButtonElement } | null {
  if (doc.querySelector('[data-testid="error-banner"]')) return null;
  const b = el(doc, 'div', 'crash-banner');
  b.dataset['testid'] = 'error-banner';
  b.setAttribute('role', 'alert');
  const text = el(doc, 'div', 'crash-banner-text');
  text.append(
    el(doc, 'strong', '', 'Something went wrong.'),
    el(doc, 'span', '', ' Reloading usually fixes it. Your progress is saved.'),
  );
  const reload = el(doc, 'button', 'crash-btn primary', 'Reload');
  reload.type = 'button';
  const dismiss = el(doc, 'button', 'crash-btn', 'Dismiss');
  dismiss.type = 'button';
  const actions = el(doc, 'div', 'crash-banner-actions');
  actions.append(reload, dismiss);
  b.append(text, actions);
  doc.body.append(b);
  return { root: b, reload, dismiss };
}

/**
 * The game could not start: drop the boot intro and say why, with a Try again button (the caller
 * wires it). `webgl` is whether WebGL is available (false names it as the reason).
 */
export function bootFailure(
  doc: Document,
  webgl: boolean,
): { root: HTMLElement; retry: HTMLButtonElement } {
  doc.getElementById('boot-intro')?.remove();
  delete doc.documentElement.dataset['intro'];
  doc.querySelector('[data-testid="boot-failure"]')?.remove();
  const screen = el(doc, 'div', 'crash-screen');
  screen.dataset['testid'] = 'boot-failure';
  screen.setAttribute('role', 'alert');
  const card = el(doc, 'div', 'crash-card');
  const ring = el(doc, 'div', 'crash-ring', '!');
  ring.setAttribute('aria-hidden', 'true');
  const why = webgl
    ? 'Something went wrong while starting. Your progress is safe.'
    : "This device's graphics (WebGL) aren't available right now, and the board needs them. Closing other apps or restarting the device usually helps.";
  const retry = el(doc, 'button', 'crash-btn primary big', 'Try again');
  retry.type = 'button';
  card.append(
    ring,
    el(doc, 'h1', 'crash-title', "Bounceback couldn't start"),
    el(doc, 'p', 'crash-why', why),
    retry,
  );
  screen.append(card);
  doc.body.append(screen);
  retry.focus();
  return { root: screen, retry };
}
