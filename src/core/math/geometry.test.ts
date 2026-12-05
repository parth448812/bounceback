import { describe, expect, it } from 'vitest';
import { closestPointOnSegment } from './geometry';

describe('geometry', () => {
  it('GEO-01 closestPointOnSegment returns endpoint A, endpoint B, or the interior projection', () => {
    const out = { x: 0, y: 0 };
    closestPointOnSegment(-5, 3, 0, 0, 10, 0, out);
    expect(out).toEqual({ x: 0, y: 0 });
    closestPointOnSegment(15, -3, 0, 0, 10, 0, out);
    expect(out).toEqual({ x: 10, y: 0 });
    closestPointOnSegment(4, 7, 0, 0, 10, 0, out);
    expect(out).toEqual({ x: 4, y: 0 });
    closestPointOnSegment(0, 10, 0, 0, 10, 10, out);
    expect(out).toEqual({ x: 5, y: 5 });
  });

  it('GEO-01 a zero-length segment returns its point', () => {
    const out = { x: 0, y: 0 };
    closestPointOnSegment(9, 9, 2, 3, 2, 3, out);
    expect(out).toEqual({ x: 2, y: 3 });
  });
});
