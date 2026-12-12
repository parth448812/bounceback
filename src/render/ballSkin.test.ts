import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { BALLS } from '../content/cosmetics';
import { drawBallSkin } from './stage';

describe('COS-05 launch marker', () => {
  it('COS-05 every ball skin draws its launch marker inside its own circle, with no stray line from the origin', () => {
    const x = 500;
    const y = 1300;
    const r = 18;
    for (const skin of BALLS) {
      const g = new Graphics();
      drawBallSkin(g, x, y, r, skin, 0xffffff);
      const b = g.getLocalBounds();
      const where = `${skin.id} bounds ${b.minX},${b.minY}..${b.maxX},${b.maxY}`;
      expect(b.minX, where).toBeGreaterThanOrEqual(x - r - 1);
      expect(b.minY, where).toBeGreaterThanOrEqual(y - r - 1);
      expect(b.maxX, where).toBeLessThanOrEqual(x + r + 1);
      expect(b.maxY, where).toBeLessThanOrEqual(y + r + 1);
      g.destroy();
    }
  });
});
