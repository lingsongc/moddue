// An outlined box in the place of each picture on a page whose image isn't on this device yet.
import { useSyncExternalStore } from 'react';
import { usePage, useDocuments } from '@embedpdf/react/runtime';
import { Image } from '@keyline-icons/react';
import type { PdfPictures } from '../pdfPictures';
import { standing } from '../pictureFrame';
import styles from './PdfPages.module.css';

export function MissingPictures({ pictures }: { pictures: PdfPictures }) {
  const page = usePage();
  const documents = useDocuments();
  const missing = useSyncExternalStore(pictures.subscribe, pictures.missing);
  if (missing.length === 0) return null;
  const pages = documents.listPages(), index = pages.findIndex(({ ref }) => ref.objectNumber === page.ref.objectNumber);
  const scale = page.transform.viewScale;
  return missing.filter(record => record.page === index).map(({ id, geometry }) => {
    if (!geometry || !('box' in geometry)) return null;
    const { x, y, width, height } = standing(geometry.box, pages[index].rotation);
    return <div key={id} className={styles.missingPicture} role="img" aria-label="Picture that isn’t on this device yet"
      style={{ left: x * scale, top: y * scale, inlineSize: width * scale, blockSize: height * scale }}><Image /></div>;
  });
}
