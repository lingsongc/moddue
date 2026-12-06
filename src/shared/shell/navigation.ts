// Path-based navigation shared by the web and app shells.
export function pathFor(page: string): string {
  return page === 'home' ? '/' : `/${page}`;
}

// The browser fires popstate only for Back and Forward, so in-app moves announce themselves the same way.
// Moving to the current address does nothing, as hash links did.
export function go(path: string, replace = false, state: unknown = null) {
  if (location.pathname === path) return;
  if (replace) history.replaceState(state, '', path);
  else history.pushState(state, '', path);
  dispatchEvent(new PopStateEvent('popstate'));
}
