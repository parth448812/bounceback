export type FormFactor = 'phone' | 'tv';

/** M0 placeholder Home screen. Replaced by the Preact Home screen in M3. */
export function renderHello(root: HTMLElement, formFactor: FormFactor): void {
  root.replaceChildren();
  const main = document.createElement('main');
  main.className = 'hello';
  main.dataset['testid'] = 'home';
  const h1 = document.createElement('h1');
  h1.textContent = 'Bounceback';
  const p = document.createElement('p');
  p.textContent = 'Hello! Foundations are in place.';
  const ff = document.createElement('p');
  ff.textContent = `Form factor: ${formFactor}`;
  main.append(h1, p, ff);
  root.append(main);
}
