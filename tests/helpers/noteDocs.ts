// Builds and reads small note documents the way the editor stores them.
import * as Y from 'yjs';
import { noteFragment, readUpdate } from '../../src/shared/sync/notes/noteText';

export function element(name: string, children: (string | Y.XmlElement)[] = [], attributes: Record<string, string> = {}): Y.XmlElement {
  const node = new Y.XmlElement(name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.insert(0, children.map(child => typeof child === 'string' ? new Y.XmlText(child) : child));
  return node;
}

/** The update holding a whole document made of these blocks. */
export function noteUpdate(...blocks: Y.XmlElement[]): Uint8Array {
  const doc = new Y.Doc();
  doc.getXmlFragment(noteFragment).insert(0, blocks);
  return Y.encodeStateAsUpdateV2(doc);
}

export const paragraphUpdate = (text: string) => noteUpdate(element('paragraph', [text]));
export const textOf = (update: Uint8Array | null) => readUpdate(update).text;
export const docOf = (update: Uint8Array | null) => {
  const doc = new Y.Doc();
  if (update) Y.applyUpdateV2(doc, update);
  return doc;
};
