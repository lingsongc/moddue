// Finds text in the open PDF: a search field with how many places were found, and Next and Previous between them.
import { ChevronDown, ChevronUp, X } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { SearchBar } from '../../../components/Fields/SearchBar';
import { usePdfSearch } from '../engine/PdfPages';
import styles from './PdfViewer.module.css';

export function FindInPdf({ onClose }: { onClose(): void }) {
  const { count, current, status, find, next, previous } = usePdfSearch();
  const message = count > 0 ? `${current} of ${count}` : status === 'searching' ? 'Searching…'
    : status === 'complete' ? 'No matches' : status === 'error' ? 'Couldn’t search this PDF.' : '';
  return <div className={styles.find} role="search" aria-label="Find in PDF" onKeyDown={event => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (event.shiftKey) previous(); else next();
  }}>
    <SearchBar placeholder="Find in PDF" autoFocus onChange={find} />
    <div className={styles.matches}>
      <span className={styles.found} role="status">{message}</span>
      <Button variant="plain" iconOnly icon={<ChevronUp />} aria-label="Previous match" isDisabled={count === 0} onPress={previous} />
      <Button variant="plain" iconOnly icon={<ChevronDown />} aria-label="Next match" isDisabled={count === 0} onPress={next} />
      <Button variant="plain" iconOnly icon={<X />} aria-label="Close find" onPress={onClose} />
    </div>
  </div>;
}
