import { describe, expect, it } from 'vitest';
import { classifySwipe } from '../../../src/ui/gestures/swipePaging';

// A swipe on a 412px screen, starting mid-screen at x 200.
function swipe(dx: number, { dy = 10, durationMs = 400, startX = 200 } = {}) {
  return classifySwipe({
    startX,
    startY: 400,
    endX: startX + dx,
    endY: 400 + dy,
    durationMs,
    viewportWidth: 412,
  });
}

describe('classifySwipe', () => {
  it('pages next on a left swipe of at least 30% of the width', () => {
    expect(swipe(-150)).toBe('next');
  });

  it('pages prev on a right swipe of at least 30% of the width', () => {
    expect(swipe(130)).toBe('prev');
  });

  it('pages on a shorter swipe released at 0.3 px/ms or faster', () => {
    expect(swipe(-100, { durationMs: 200 })).toBe('next');
    expect(swipe(100, { durationMs: 200 })).toBe('prev');
  });

  it('ignores a short, slow swipe', () => {
    expect(swipe(-100, { durationMs: 1000 })).toBeNull();
  });

  it('ignores a swipe more than 30° off horizontal', () => {
    expect(swipe(-150, { dy: 100 })).toBeNull();
  });

  it('ignores swipes that start within 32px of either edge', () => {
    expect(swipe(150, { startX: 20 })).toBeNull();
    expect(swipe(-150, { startX: 395 })).toBeNull();
  });

  it('ignores a tap', () => {
    expect(swipe(0, { dy: 0, durationMs: 100 })).toBeNull();
  });
});
