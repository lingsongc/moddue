// What a search result adds to its row: the folder it is in and, for a note, the piece of its text with the words found,
// which are marked as plain text.
import type { ExcerptPart } from '../noteSearch';
import styles from './FoundIn.module.css';

/** location is null for an item directly in the folder being searched. */
export type Found = { location: string | null; excerpt: ExcerptPart[] | null };

export function FoundIn({ location, excerpt }: Found) {
  return <>
    {location && <span className={styles.location}>{location}</span>}
    {excerpt && <span className={styles.excerpt}>{excerpt.map((part, index) => part.isMatch ? <mark key={index}>{part.text}</mark> : part.text)}</span>}
  </>;
}

/** The same, for screen readers. */
export const foundLabel = ({ location, excerpt }: Found) =>
  [location && `In ${location}`, excerpt?.map(part => part.text).join('')].filter(Boolean).join(' · ');
