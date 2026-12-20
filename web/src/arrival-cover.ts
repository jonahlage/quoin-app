/**
 * Holds the covering light, then lets it fade once the scene is ready.
 * Placed pieces stay hidden until they are in the scene.
 *
 * `light` is the overlay, or null when the page has none. `ready` settles
 * when the yard and the desk are in. `fade` is called with 0 to lift the
 * cover. Returns nothing. Sets the overlay to fully opaque at once, then
 * fades it off whether `ready` fulfills or rejects, so a failed load still
 * reveals the cabin. Does not wait for the fade itself.
 */
export function holdArrivalCover(
  light: { style: { opacity: string } } | null,
  ready: Promise<unknown>,
  fade: (to: number) => void,
): void {
  if (light) {
    // The first frames can paint before the yard import finishes. Keep the
    // cover fully up so those frames never show an empty shell.
    light.style.opacity = "1";
  }
  void ready.then(
    // A rejected load still lifts the cover. Leaving it up would hide the
    // cabin for the rest of the visit.
    () => fade(0),
    () => fade(0),
  );
}
