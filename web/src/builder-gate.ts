/**
 * The cabin builder is a dev page. A normal visit, including a production build that
 * somehow has the file, does not open it. Only /builder and /builder.html count, and a
 * trailing slash is ignored.
 */
export function builderOpen(input: { dev: boolean; pathname: string }): boolean {
  if (!input.dev) {
    return false;
  }

  const path = input.pathname.length > 1 && input.pathname.endsWith("/")
    ? input.pathname.slice(0, -1)
    : input.pathname;
  return path === "/builder" || path === "/builder.html";
}
