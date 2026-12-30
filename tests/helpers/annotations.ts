// Sample annotation records, one valid example for every kind.
import type { AnnotationRecord } from '../../src/shared/features/pdf/domain/annotation';
import { encodeStrokes, type Stroke } from '../../src/shared/features/pdf/domain/strokes';

export const sampleStrokes: Stroke[] = [[[10, 10], [20.5, 12.25], [30, 9]], [[40, 40]], [[5, 60], [6, 70]]];

const shared = { schemaVersion: 1 as const, appDataId: 'app-data-1', attachmentId: 'f', page: 0, createdAt: '2026-12-29T10:00:00Z',
  color: '#ffd54a', opacity: 1, fill: null, author: null, imageId: null, strokes: null, strokeEdits: null, strokeNotes: null, width: null, text: '', fontSize: null };
const quads: AnnotationRecord['geometry'] = { quads: [[10, 10, 90, 10, 90, 22, 10, 22]] };
const ink = { strokes: encodeStrokes(sampleStrokes), width: 2, geometry: null, strokeEdits: '', strokeNotes: [] };
const box = { box: { x: 10, y: 120, width: 80, height: 40 } };
const path = (...points: [number, number][]) => ({ points, ends: ['none', 'none'] as ['none', 'none'] });

export const samples: Record<AnnotationRecord['kind'], AnnotationRecord> = {
  highlight: { ...shared, id: 'highlight', kind: 'highlight', geometry: quads },
  underline: { ...shared, id: 'underline', kind: 'underline', geometry: quads },
  strikethrough: { ...shared, id: 'strikethrough', kind: 'strikethrough', geometry: quads },
  pen: { ...shared, id: 'pen', kind: 'pen', ...ink },
  highlighter: { ...shared, id: 'highlighter', kind: 'highlighter', ...ink, opacity: 0.4 },
  comment: { ...shared, id: 'comment', kind: 'comment', geometry: { point: [50, 60] }, text: 'Check this' },
  textBox: { ...shared, id: 'textBox', kind: 'textBox', geometry: { box: { x: 10, y: 20, width: 200, height: 40 } }, text: 'Answer', fontSize: 14 },
  rectangle: { ...shared, id: 'rectangle', kind: 'rectangle', width: 2, geometry: box, fill: '#a5e887' },
  ellipse: { ...shared, id: 'ellipse', kind: 'ellipse', width: 2, geometry: box },
  line: { ...shared, id: 'line', kind: 'line', width: 2, geometry: path([10, 200], [90, 210.25]) },
  arrow: { ...shared, id: 'arrow', kind: 'arrow', width: 2, geometry: { points: [[10, 220], [90, 240]], ends: ['none', 'open-arrow'] } },
  polygon: { ...shared, id: 'polygon', kind: 'polygon', width: 2, geometry: path([10, 260], [90, 260], [50, 290]) },
  polyline: { ...shared, id: 'polyline', kind: 'polyline', width: 2, geometry: { points: [[10, 300], [90, 300], [50, 330]], ends: ['circle', 'closed-arrow'] } },
  picture: { ...shared, id: 'picture', kind: 'picture', color: '#000000', geometry: box, imageId: 'image' },
};

/** Every sample but the picture, which also needs its image to be put on a page. */
export const samplesWithoutImages = Object.values(samples).filter(({ imageId }) => imageId === null);
