// Android's Back button first closes what is open over the page: a sheet, dialog, menu or list. MainActivity asks here, and
// goes to the previous page when nothing was open.
declare global {
  interface Window { moddueCloseOverlay?: () => boolean }
}

// Toasts have the alertdialog role and don't hold Back up.
const overlays = '[role=dialog], [role=menu], [role=listbox]';

/** Returns whether something was open. One that refuses to close, such as a sheet that is saving, still stays on its page. */
export function closeOverlay(): boolean {
  const top = [...document.querySelectorAll(overlays)].filter(element => element.getClientRects().length > 0).at(-1);
  if (!top) return false;
  // A list in a sheet closes with it: Escape on the list itself could clear what is chosen. The @ list leaves focus in the text.
  const surface = top.closest('[role=dialog]') ?? top;
  const focused = document.activeElement;
  const target = !focused || focused === document.body || surface.contains(focused) ? surface : focused;
  for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
  return true;
}

export function handleAndroidBack(): void {
  window.moddueCloseOverlay = closeOverlay;
}
