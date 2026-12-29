// Scrolls something just added to a note clear of the toolbar floating over the text, whatever height the toolbar has now.
const gap = 16;

export function scrollClear(element: Element): void {
  const toolbar = element.closest('[data-note-editor]')?.querySelector('[data-note-toolbar]');
  if (!toolbar) return;
  const { top, bottom } = element.getBoundingClientRect();
  // Something taller than the room there is shows its start.
  const distance = Math.min(bottom + gap - toolbar.getBoundingClientRect().top, top - gap);
  if (distance > 0) window.scrollBy({ top: distance, behavior: 'instant' });
}
