// Text of a search result with the words found marked, and what a search adds to the item's row.
import type { MarkedPart } from '../noteSearch';
import styles from './MarkedText.module.css';

/** location is null for an item directly in the folder being searched, excerpt for one found by its name only. */
export type Found = { name: MarkedPart[]; location: string | null; excerpt: MarkedPart[] | null };

export function MarkedText({ parts }: { parts: readonly MarkedPart[] }) {
  return <span className={styles.text}>{parts.map((part, index) => part.isMatch ? <mark key={index}>{part.text}</mark> : part.text)}</span>;
}

/** Where the item is and its excerpt, for screen readers. */
export const foundLabel = ({ location, excerpt }: Found) =>
  [location && `In ${location}`, excerpt?.map(part => part.text).join('')].filter(Boolean).join(' · ');
