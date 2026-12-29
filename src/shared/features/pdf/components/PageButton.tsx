// The page the reader is on, such as 3 / 42, which asks for a page to go to when pressed.
import { useState } from 'react';
import type { Presentation } from '../../../components/Dialog/DialogOrSheet';
import { NameDialog } from '../../../components/Dialog/NameDialog';
import { ToolbarButton } from '../../../components/Toolbar/Toolbar';
import { usePdfView } from '../engine/PdfPages';
import { pageIndexFrom } from '../pdfPlace';
import styles from './PdfViewer.module.css';

export function PageButton({ presentation }: { presentation: Presentation }) {
  const { pageIndex, pageCount, goToPage } = usePdfView();
  const [asking, setAsking] = useState(false);
  return <>
    <ToolbarButton label={`Page ${pageIndex + 1} of ${pageCount}, go to page`} className={styles.page} onPress={() => setAsking(true)}>{pageIndex + 1} / {pageCount}</ToolbarButton>
    {asking && <NameDialog presentation={presentation} title="Go to page" label="Page number" saveLabel="Go" inputMode="numeric"
      failure={`Enter a page from 1 to ${pageCount}.`} onClose={() => setAsking(false)}
      onSave={async text => {
        const index = pageIndexFrom(text, pageCount);
        if (index === null) throw new Error('No such page');
        goToPage(index);
      }} />}
  </>;
}
