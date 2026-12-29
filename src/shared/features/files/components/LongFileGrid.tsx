// A FileGrid for lists of any length: it scrolls with the page and draws only the rows or tiles on screen.
import { useMemo } from 'react';
import { Virtualizer, type Key } from 'react-aria-components';
import { ItemLayout } from '../itemLayout';
import { FileGrid, type FileGridProps } from './FileRow';

// Kept between visits, one map for each way of showing items.
const heights = { list: new Map<Key, number>(), grid: new Map<Key, number>() };

export function LongFileGrid(props: FileGridProps) {
  const { mode = 'list' } = props;
  const layout = useMemo(() => new ItemLayout(mode, parseFloat(getComputedStyle(document.documentElement).fontSize), heights[mode]), [mode]);
  return <Virtualizer layout={layout}><FileGrid {...props} /></Virtualizer>;
}
