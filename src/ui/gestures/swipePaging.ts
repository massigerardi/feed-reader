// Swipe paging in the reader (UI-SPEC I-3): a horizontal swipe pages to the next article (left) or
// the previous one (right). The content never follows the finger; only the release decides.
import { type RefObject, useEffect, useRef } from 'react';
import type { NeighborDirection } from '../../services/articles';
import { startsInEdgeZone } from './edgeDeadZone';

// A swipe pages when it travels this share of the viewport width, or releases this fast (px/ms).
const MIN_TRAVEL_RATIO = 0.3;
const MIN_VELOCITY = 0.3;
// ...and stays within this angle of horizontal.
const MAX_ANGLE = Math.PI / 6;

// Blocks that scroll sideways on their own: a swipe that starts in one belongs to it.
const SCROLL_BLOCKS = 'pre, .reader-scroll-x';

export type Swipe = {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  durationMs: number;
  viewportWidth: number;
};

// The page a finished swipe asks for, or null. Starts in a screen-edge zone belong to the system
// back gesture. The velocity is the average over the whole gesture.
export function classifySwipe({
  startX,
  startY,
  endX,
  endY,
  durationMs,
  viewportWidth,
}: Swipe): NeighborDirection | null {
  if (startsInEdgeZone(startX, viewportWidth)) {
    return null;
  }
  const dx = endX - startX;
  const travel = Math.abs(dx);
  if (Math.atan2(Math.abs(endY - startY), travel) > MAX_ANGLE) {
    return null;
  }
  if (travel < MIN_TRAVEL_RATIO * viewportWidth && !(travel / durationMs >= MIN_VELOCITY)) {
    return null;
  }
  return dx < 0 ? 'next' : 'prev';
}

// Calls onPage when a single-finger swipe on the element asks for a page. Passive listeners, so
// vertical scrolling is never held up, and nothing moves with the finger.
export function useSwipePaging(
  ref: RefObject<HTMLElement | null>,
  onPage: (direction: NeighborDirection) => void,
): void {
  const latest = useRef(onPage);
  useEffect(() => {
    latest.current = onPage;
  });

  useEffect(() => {
    const element = ref.current;
    if (element === null) {
      return;
    }
    let start: { x: number; y: number; time: number } | null = null;
    const onStart = (event: TouchEvent) => {
      const inScrollBlock =
        event.target instanceof Element && event.target.closest(SCROLL_BLOCKS) !== null;
      // A second finger cancels the gesture.
      start =
        event.touches.length === 1 && !inScrollBlock
          ? { x: event.touches[0].clientX, y: event.touches[0].clientY, time: event.timeStamp }
          : null;
    };
    const onEnd = (event: TouchEvent) => {
      const from = start;
      start = null;
      if (from === null || event.touches.length > 0) {
        return;
      }
      const touch = event.changedTouches[0];
      const direction = classifySwipe({
        startX: from.x,
        startY: from.y,
        endX: touch.clientX,
        endY: touch.clientY,
        durationMs: event.timeStamp - from.time,
        viewportWidth: window.innerWidth,
      });
      if (direction !== null) {
        latest.current(direction);
      }
    };
    const onCancel = () => {
      start = null;
    };
    element.addEventListener('touchstart', onStart, { passive: true });
    element.addEventListener('touchend', onEnd, { passive: true });
    element.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      element.removeEventListener('touchstart', onStart);
      element.removeEventListener('touchend', onEnd);
      element.removeEventListener('touchcancel', onCancel);
    };
  }, [ref]);
}
