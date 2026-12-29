// A small view of an image file already on this device, read once it scrolls into view. Shows the file's icon until then,
// and when it can't be read.
import { useEffect, useRef, useState } from 'react';
import { Image } from '@keyline-icons/react/fill';
import { attachmentRepository } from '../data-access/attachmentStore';
import { imageAddress } from '../openFile';
import styles from './FileList.module.css';

export function ImageThumbnail({ fileId }: { fileId: string }) {
  const place = useRef<HTMLSpanElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let left = false;
    let release = () => {};
    const load = async () => {
      const contents = await attachmentRepository.contents(fileId, { countsAsOpened: false });
      if (left || contents.status !== 'ok') return;
      const address = imageAddress(contents.source);
      release = address.release;
      setSrc(address.src);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      load().catch(() => {});
    }, { rootMargin: '200px' });
    observer.observe(place.current!);
    return () => {
      left = true;
      observer.disconnect();
      release();
      setSrc(null);
    };
  }, [fileId]);
  return <span ref={place} className={src ? styles.preview : styles.noPreview}>
    {src ? <img src={src} alt="" decoding="async" onError={() => setSrc(null)} /> : <Image />}
  </span>;
}
