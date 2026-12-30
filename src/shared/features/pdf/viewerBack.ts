// What Escape and Android's Back close next in the PDF viewer: the innermost thing open, and the viewer itself last. Menus and
// the comment editor lie above the viewer and close by themselves.
export type OpenParts = { typing: boolean; tool: boolean; selection: boolean; find: boolean };

const order = ['typing', 'tool', 'selection', 'find'] as const;

export const nextToClose = (open: OpenParts): keyof OpenParts | 'viewer' => order.find(part => open[part]) ?? 'viewer';
