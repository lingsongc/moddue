// The icon of each kind of annotation that has a tool, for the toolbars.
import { ArrowUpRight, Circle, Highlighter, MessageSquare, Pen, Scribble, Slash, Square, Strikethrough, Type, Underline } from '@keyline-icons/react';
import type { AnnotationKind } from '../domain/annotation';

const icons = { highlight: Highlighter, underline: Underline, strikethrough: Strikethrough, pen: Pen, highlighter: Scribble,
  comment: MessageSquare, textBox: Type, rectangle: Square, ellipse: Circle, line: Slash, arrow: ArrowUpRight } satisfies Partial<Record<AnnotationKind, unknown>>;
export type DrawnKind = keyof typeof icons;

export function AnnotationIcon({ kind }: { kind: DrawnKind }) {
  const Icon = icons[kind];
  return <Icon />;
}
