/**
 * Decide whether this visit may open the cabin builder.
 *
 * `input.dev` is true only in a development build, and `input.pathname` is the
 * page path. Returns true only for `/builder` or `/builder.html` in that
 * development build. A trailing slash is ignored. A production visit, including
 * one that still has the file, returns false. Does not load the builder.
 */
export function builderOpen(input: { dev: boolean; pathname: string }): boolean {
  if (!input.dev) {
    return false;
  }

  // A trailing slash is the same page, so /builder/ still opens the builder.
  const path = input.pathname.length > 1 && input.pathname.endsWith("/")
    ? input.pathname.slice(0, -1)
    : input.pathname;
  return path === "/builder" || path === "/builder.html";
}
