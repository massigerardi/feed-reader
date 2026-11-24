// Swipes that start this close to the left or right screen edge belong to the Android system back
// gesture, never to the app (UI-SPEC E1).
export const EDGE_ZONE_PX = 32;

// Whether a gesture starting at clientX, in a viewport viewportWidth wide, starts in an edge zone.
export function startsInEdgeZone(
  clientX: number,
  viewportWidth: number,
  zone: number = EDGE_ZONE_PX,
): boolean {
  return clientX < zone || clientX > viewportWidth - zone;
}
