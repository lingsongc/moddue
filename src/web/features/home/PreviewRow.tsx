// One Components page sample beside its name and measured or given sizes.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import styles from './ComponentPreview.module.css';

export function PreviewRow({ children, label, target, values, flush = false }: { children: ReactNode; label: string; target?: string; values?: string; flush?: boolean }) {
  const sample = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState('');

  useEffect(() => {
    const root = sample.current;
    if (!root || values) return;
    let element: Element | null = null;
    const measure = () => {
      if (!element) return;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      // SVG dimensions stay stable while the spinner rotates.
      const height = element instanceof SVGElement ? parseFloat(style.height) : rect.height;
      const width = element instanceof SVGElement ? parseFloat(style.width) : rect.width;
      setDimensions(`Height: ${Number(height.toFixed(2))}px · Width: ${Number(width.toFixed(2))}px · Corner radius: ${style.borderRadius} · Padding: ${style.padding}`);
    };
    const observer = new ResizeObserver(measure);
    const findControl = () => {
      const next = target ? root.querySelector(target) : root.firstElementChild;
      if (next === element) return;
      observer.disconnect();
      element = next;
      if (element) { observer.observe(element); measure(); }
    };
    // React Aria collection items can appear after the preview row mounts.
    const mutations = new MutationObserver(findControl);
    mutations.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['role'] });
    findControl();
    return () => { observer.disconnect(); mutations.disconnect(); };
  }, [target, values]);

  return <div className={styles.row}>
    <div ref={sample} className={`${styles.sample} ${flush ? styles.flush : ''}`}>{children}</div>
    <div>
      <p className={styles.label}>{label}</p>
      <p className={styles.values}>{values ?? dimensions}</p>
    </div>
  </div>;
}
