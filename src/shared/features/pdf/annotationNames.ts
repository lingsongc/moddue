// What each kind of annotation is called.
import type { AnnotationKind } from './domain/annotation';

export const annotationNames: Record<AnnotationKind, string> = { highlight: 'Highlight', underline: 'Underline', strikethrough: 'Strikethrough',
  pen: 'Pen drawing', highlighter: 'Highlighter drawing', comment: 'Comment', textBox: 'Text box' };
