// What each kind of annotation is called.
import type { AnnotationKind } from './domain/annotation';

export const annotationNames: Record<AnnotationKind, string> = { highlight: 'Text highlight', underline: 'Underline', strikethrough: 'Strikethrough',
  pen: 'Pen drawing', highlighter: 'Freehand highlight', comment: 'Comment', textBox: 'Text box',
  rectangle: 'Rectangle', ellipse: 'Ellipse', line: 'Line', arrow: 'Arrow', polygon: 'Polygon', polyline: 'Connected lines', picture: 'Picture' };
