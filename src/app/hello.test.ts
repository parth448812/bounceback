// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { renderHello } from './hello';

describe('hello screen', () => {
  it('SMOKE renders the title and the form factor', () => {
    const root = document.createElement('div');
    renderHello(root, 'phone');
    expect(root.querySelector('h1')?.textContent).toBe('Bounceback');
    expect(root.textContent).toContain('phone');
    expect(root.querySelector('[data-testid="home"]')).not.toBeNull();
  });
});
