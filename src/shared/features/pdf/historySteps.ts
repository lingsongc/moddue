// Undo and Redo without stopping at a comment or text box that has no text. Those aren't stored, so one brought back would only
// be a mark on the page that is gone the next time the PDF opens.

/** Enough for any one action, and a stop if the page never settles. */
const mostSteps = 10;

export async function stepPastBlanks(step: () => unknown, canStep: () => boolean, hasBlank: () => boolean): Promise<void> {
  for (let taken = 0; taken < mostSteps && canStep(); taken += 1) {
    await step();
    if (!hasBlank()) return;
  }
}
