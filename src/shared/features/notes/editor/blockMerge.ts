// Applies edited content back to a note's live Yjs document one top-level block at a time, so other devices' edits to other
// blocks stay. The edited content is compared with what it was edited from, not with the live text, so blocks the user didn't
// edit are never touched.
import type { JSONContent } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { prosemirrorJSONToYDoc, yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { noteFragment } from '../../../sync/notes/noteText';
import { diff, mergeWords } from './textDiff';

export interface BlockSession {
  /** Applies the changes from the last applied content to next. beforeOverwrite runs first if a changed block also changed elsewhere. */
  apply(next: JSONContent, beforeOverwrite: () => void): void;
}
/** element is null for a block the fragment doesn't hold; seen is what it held when last applied or read here. */
type Block = { base: JSONContent; key: string; element: Y.XmlElement | null; seen: string };
type Change = { removed: Block[]; added: JSONContent[] };

const wordBlocks = new Set(['paragraph', 'heading']);
// Below this share of common words, two paragraphs are taken as different ones instead of one that was edited.
const alikeEnough = 0.3;
const maxPairings = 10_000;

/** The note's text as the editor's JSON, one block for each block in the fragment. Changes nothing in the document. */
export function readBlocks(fragment: Y.XmlFragment): JSONContent {
  return yXmlFragmentToProsemirrorJSON(fragment) as JSONContent;
}

/** base is the content next will be compared with, one block for each block in the fragment. */
export function startBlockSession(fragment: Y.XmlFragment, schema: Schema, base: JSONContent, origin?: unknown): BlockSession {
  // Filled in the same way on both sides, so an attribute left at its default isn't taken for an edit.
  const complete = (block: JSONContent) => schema.nodeFromJSON(block).toJSON() as JSONContent;
  const present = () => fragment.toArray() as Y.XmlElement[];
  const live = (element: Y.XmlElement) => element.toString();
  const remember = (block: JSONContent, element: Y.XmlElement | null): Block =>
    ({ base: block, key: JSON.stringify(block), element, seen: element ? live(element) : '' });

  const elements = present();
  const baseBlocks = (base.content ?? []).map(complete);
  if (elements.length && elements.length !== baseBlocks.length) throw new Error('The content doesn’t match the note’s blocks');
  let blocks = baseBlocks.map((block, index) => remember(block, elements[index] ?? null));

  return {
    apply(next, beforeOverwrite) {
      const nextBlocks = (next.content ?? []).map(complete);
      const steps: (Block | Change)[] = [];
      let from = 0;
      for (const { start, end, insert } of diff(blocks.map(block => block.key), nextBlocks.map(block => JSON.stringify(block)))) {
        steps.push(...blocks.slice(from, start), { removed: blocks.slice(start, end), added: nextBlocks.slice(insert.start, insert.end) });
        from = end;
      }
      if (from === 0 && steps.length === 0) return;
      steps.push(...blocks.slice(from));

      const held = new Set(present());
      const changedElsewhere = ({ element, seen }: Block) => element !== null && held.has(element) && live(element) !== seen;
      if (steps.some(step => 'removed' in step && step.removed.some(changedElsewhere))) beforeOverwrite();
      fragment.doc!.transact(() => {
        const done: Block[] = [];
        for (const step of steps) done.push(...'removed' in step ? change(step, done) : [step]);
        blocks = done;
      }, origin);
    },
  };

  function change({ removed, added }: Change, before: readonly Block[]): Block[] {
    const position = (element: Y.XmlElement | null) => element ? present().indexOf(element) : -1;
    const partners = pairUp(removed, added);
    const kept = new Set(partners.filter(partner => partner !== null));
    // New blocks take the place of the ones they replace, or follow the nearest earlier block still in the note.
    let place = Math.min(...removed.map(block => position(block.element)).filter(index => index >= 0));
    if (!Number.isFinite(place)) place = Math.max(-1, position(before.filter(block => position(block.element) >= 0).at(-1)?.element ?? null)) + 1;

    const done = added.map((block, index) => {
      const partner = partners[index];
      if (partner && position(partner.element) >= 0 && writeWords(partner, block)) {
        place = position(partner.element) + 1;
        return remember(block, partner.element);
      }
      if (partner) kept.delete(partner);
      const element = toElement(block);
      fragment.insert(place++, [element]);
      return remember(block, element);
    });
    for (const block of removed) {
      const index = position(block.element);
      if (index >= 0 && !kept.has(block)) fragment.delete(index, 1);
    }
    return done;
  }

  function toElement(block: JSONContent): Y.XmlElement {
    const doc = prosemirrorJSONToYDoc(schema, { type: 'doc', content: [block] }, noteFragment);
    try {
      return (doc.getXmlFragment(noteFragment).get(0) as Y.XmlElement).clone();
    } finally {
      doc.destroy();
    }
  }
}

/** Changes only the words that differ, keeping words changed elsewhere; false when either text has formatting. */
function writeWords({ base, element }: Block, next: JSONContent): boolean {
  const before = plainText(base), after = plainText(next);
  const child = element!.length === 1 ? element!.get(0) : null;
  if (before === null || after === null || !(child instanceof Y.XmlText)) return false;
  const delta = child.toDelta() as { insert: unknown; attributes?: object }[];
  if (delta.some(part => typeof part.insert !== 'string' || part.attributes)) return false;
  for (const { start, end, text } of mergeWords(before, after, delta.map(part => part.insert).join('')).reverse()) {
    if (end > start) child.delete(start, end - start);
    if (text) child.insert(start, text);
  }
  return true;
}

/** The text of a paragraph or heading without formatting, or null. */
function plainText(block: JSONContent): string | null {
  const [only, ...rest] = block.content ?? [];
  return wordBlocks.has(block.type ?? '') && !rest.length && only?.text && !only.marks?.length ? only.text : null;
}

// For each added block, the removed one it was edited from, or null: the closest matches in order.
function pairUp(removed: readonly Block[], added: readonly JSONContent[]): (Block | null)[] {
  const partners: (Block | null)[] = added.map(() => null);
  if (removed.length * added.length > maxPairings) return partners;
  const alike = removed.map(({ base }) => added.map(block => likeness(base, block)));
  const best = removed.map(() => added.map(() => 0));
  const at = (row: number, column: number) => best[row]?.[column] ?? 0;
  for (let row = removed.length - 1; row >= 0; row--) {
    for (let column = added.length - 1; column >= 0; column--) {
      best[row][column] = Math.max(at(row + 1, column), at(row, column + 1), alike[row][column] ? alike[row][column] + at(row + 1, column + 1) : 0);
    }
  }
  for (let row = 0, column = 0; row < removed.length && column < added.length;) {
    if (best[row][column] === at(row + 1, column)) row++;
    else if (best[row][column] === at(row, column + 1)) column++;
    else partners[column++] = removed[row++];
  }
  return partners;
}

/** The share of words two plain blocks of one kind have in common, or 0 when they can't be the same block edited. */
function likeness(first: JSONContent, second: JSONContent): number {
  const before = plainText(first), after = plainText(second);
  if (before === null || after === null || first.type !== second.type || JSON.stringify(first.attrs) !== JSON.stringify(second.attrs)) return 0;
  const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [text]);
  const [some, others] = [words(before), words(after)];
  const shared = [...some].filter(word => others.has(word)).length;
  const share = 2 * shared / (some.size + others.size);
  return share >= alikeEnough || before.startsWith(after) || after.startsWith(before) ? Math.max(share, alikeEnough) : 0;
}
