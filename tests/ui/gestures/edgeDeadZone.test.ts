import { describe, expect, it } from 'vitest';
import { EDGE_ZONE_PX, startsInEdgeZone } from '../../../src/ui/gestures/edgeDeadZone';

describe('startsInEdgeZone', () => {
  it('is 32px wide', () => {
    expect(EDGE_ZONE_PX).toBe(32);
  });

  it('takes starts within 32px of either edge of a 412px screen', () => {
    expect(startsInEdgeZone(10, 412)).toBe(true);
    expect(startsInEdgeZone(31, 412)).toBe(true);
    expect(startsInEdgeZone(32, 412)).toBe(false);
    expect(startsInEdgeZone(380, 412)).toBe(false);
    expect(startsInEdgeZone(381, 412)).toBe(true);
  });

  it('takes the zone width', () => {
    expect(startsInEdgeZone(15, 412, 16)).toBe(true);
    expect(startsInEdgeZone(16, 412, 16)).toBe(false);
  });
});
