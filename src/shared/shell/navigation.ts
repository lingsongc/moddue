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

// The module to show, asked for by Modules when opening a module's page or by the Timetable page and a module's page when
// opening the Manual timetable editor, and the Handbook the Handbooks page asked Edit Handbook to edit, read from the
// history entry.
export function requestedModuleId(): string | undefined {
  const moduleId: unknown = history.state?.moduleId;
  return typeof moduleId === 'string' ? moduleId : undefined;
}

export function requestedHandbookId(): string | null {
  const handbookId: unknown = history.state?.handbookId;
  return typeof handbookId === 'string' ? handbookId : null;
}

// Edit Handbook was opened from Handbooks, so leaving steps back there; one opened without a Handbook goes to Handbooks.
export function leaveHandbookEdit() {
  if (requestedHandbookId()) history.back();
  else go(pathFor('handbooks'), true);
}
