// Finds text in the open PDF, in a small bar over the top right of its pages: a search field with how many places were found,
// and Previous and Next between them.
import { ArrowDown, ArrowUp, X } from '@keyline-icons/react';
import { SearchBar } from '../../../components/Fields/SearchBar';
import { ToolbarButton, ToolbarSurface } from '../../../components/Toolbar/Toolbar';
import { usePdfSearch } from '../engine/PdfPages';
import styles from './PdfViewer.module.css';

export function FindInPdf({ onClose }: { onClose(): void }) {
  const { count, current, status, find, next, previous } = usePdfSearch();
  const message = count > 0 ? `${current} / ${count}` : status === 'searching' ? 'Searching…'
    : status === 'complete' ? 'No matches' : status === 'error' ? 'Couldn’t search this PDF.' : '';
  return <div className={styles.find} role="search" aria-label="Find in PDF" onKeyDown={event => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (event.shiftKey) previous(); else next();
  }}>
    <ToolbarSurface className={styles.findBar}>
      <SearchBar placeholder="Find in PDF" autoFocus onChange={find} trailing={<span className={styles.found} role="status">{message}</span>} />
      <ToolbarButton icon={<ArrowUp />} label="Previous match" isDisabled={count === 0} onPress={previous} />
      <ToolbarButton icon={<ArrowDown />} label="Next match" isDisabled={count === 0} onPress={next} />
      <ToolbarButton icon={<X />} label="Close find" onPress={onClose} />
    </ToolbarSurface>
  </div>;
}
