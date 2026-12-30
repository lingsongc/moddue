// Whether an element is narrower than a width, for a layout that depends on its own space rather than the window's.
import { useLayoutEffect, useState, type RefObject } from 'react';

export function useNarrowerThan(element: RefObject<HTMLElement | null>, width: number): boolean {
  const [isNarrower, setIsNarrower] = useState(false);
  useLayoutEffect(() => {
    const measure = () => setIsNarrower(element.current!.clientWidth < width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element.current!);
    return () => observer.disconnect();
  }, [element, width]);
  return isNarrower;
}
