// The words under highlights, underlines and strikethroughs, read from the open PDF for the Annotations list. They are never
// stored: a record only holds where the marks are.
import { useEffect, useState } from 'react';
import type { DocumentHandle } from '@embedpdf/engine';
import { createCapabilityToken, definePlugin, useCapability, useDocuments } from '@embedpdf/react/runtime';
import type { AnnotationRecord } from '../domain/annotation';

type PageText = Pick<ReturnType<DocumentHandle['page']>['text'], 'layout' | 'slice'>;
type Quad = readonly number[];
type Words = ReadonlyMap<string, string>;

const PageTexts = createCapabilityToken<{ of(page: Parameters<DocumentHandle['page']>[0]): PageText }>('page-texts');
export const pageTextsPlugin = () => definePlugin({ id: 'page-texts', token: PageTexts, scope: 'document',
  create: ctx => ({ api: { of: page => ctx.doc.page(page).text } }) });

const quadsOf = ({ geometry }: AnnotationRecord): readonly Quad[] => 'quads' in geometry ? geometry.quads : [];
const noWords: Words = new Map();

/** The words under each marked text on one page, by annotation ID. Rejects when the PDF forbids copying its text. */
export async function readMarkedWords(text: PageText, records: readonly AnnotationRecord[]): Promise<Words> {
  const marked = records.filter(record => quadsOf(record).length > 0);
  if (marked.length === 0) return noWords;
  const layout = await text.layout();
  const middles = Array.from({ length: layout.charCount }, (_, index) => {
    const quad = layout.charQuad(index);
    if (!quad) return null;
    const { upperLeft: a, upperRight: b, lowerRight: c, lowerLeft: d } = quad;
    return [(a.x + b.x + c.x + d.x) / 4, (a.y + b.y + c.y + d.y) / 4] as const;
  });
  const words = new Map<string, string>();
  for (const record of marked) {
    const parts = await Promise.all(rangesUnder(middles, quadsOf(record)).map(range => text.slice(range)));
    const found = parts.join(' ').trim().replace(/\s+/g, ' ');
    if (found) words.set(record.id, found);
  }
  return words;
}

// Characters without a place, such as line breaks, belong to a range when marked characters are on both sides.
function rangesUnder(middles: readonly (readonly [number, number] | null)[], quads: readonly Quad[]): { start: number; count: number }[] {
  const ranges: { start: number; count: number }[] = [];
  let isOpen = false;
  middles.forEach((middle, index) => {
    if (!middle) return;
    if (!quads.some(quad => isInside(quad, middle))) { isOpen = false; return; }
    const last = ranges.at(-1);
    if (isOpen && last) last.count = index + 1 - last.start;
    else ranges.push({ start: index, count: 1 });
    isOpen = true;
  });
  return ranges;
}

/** Whether a point is in a quad, on whichever side its corners turn, so marks on turned text count too. */
function isInside(quad: Quad, [x, y]: readonly [number, number]): boolean {
  const sides = [0, 2, 4, 6].map(corner => {
    const [ax, ay, bx, by] = [quad[corner], quad[corner + 1], quad[(corner + 2) % 8], quad[(corner + 3) % 8]];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  });
  return sides.every(side => side >= 0) || sides.every(side => side <= 0);
}

/** The words under every marked text, read while isWanted. A page whose text can't be read is left out. */
export function useMarkedWords(records: readonly AnnotationRecord[], isWanted: boolean): Words {
  const documents = useDocuments();
  const texts = useCapability(PageTexts);
  const [words, setWords] = useState(noWords);
  useEffect(() => {
    if (!isWanted) return;
    let isCurrent = true;
    const pages = documents.listPages();
    void Promise.all(pages.map(async ({ ref }, index) => {
      const marks = records.filter(({ page }) => page === index);
      return marks.length === 0 ? noWords : readMarkedWords(texts.of(ref), marks).catch(() => noWords);
    }))
      .then(found => { if (isCurrent) setWords(new Map(found.flatMap(entries => [...entries]))); });
    return () => { isCurrent = false; };
  }, [records, isWanted, documents, texts]);
  return words;
}
