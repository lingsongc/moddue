// Shared tabs with an indicator that follows the selected tab.
import type { ReactNode } from 'react';
import { useLayoutEffect, useRef, useState } from 'react';
import {
  Tab,
  TabList,
  TabPanel,
  Tabs as AriaTabs,
} from 'react-aria-components';
import styles from './Tabs.module.css';

export type TabItem = {
  id: string;
  label: string;
  icon?: ReactNode;
  selectedIcon?: ReactNode;
  tone?: 'primary' | 'error' | 'info' | 'success';
  count?: number;
  isDisabled?: boolean;
  children: ReactNode;
};

type Key = string | number;
type ActiveIndicator = {
  x: number; y: number; width: number; height: number; radius: string; fill: string; animate: boolean;
};

export type TabsProps = {
  'aria-label': string;
  items: TabItem[];
  selectedKey?: Key;
  defaultSelectedKey?: Key;
  onSelectionChange?: (key: Key) => void;
  appearance?: 'text' | 'icons';
};
export function Tabs({
  'aria-label': ariaLabel, items, selectedKey, defaultSelectedKey,
  onSelectionChange, appearance = 'text',
}: TabsProps) {
  const firstEnabled = items.find((item) => !item.isDisabled)?.id;
  const normalizeSelection = (key: Key | null | undefined) =>
    key == null ? undefined : items.find((item) => item.id === String(key) && !item.isDisabled)?.id;
  const fallback = normalizeSelection(defaultSelectedKey) ?? firstEnabled;
  const [internalSelection, setInternalSelection] = useState<Key | undefined>(fallback);
  const effectiveSelection = selectedKey === undefined
    ? normalizeSelection(internalSelection) ?? firstEnabled
    : normalizeSelection(selectedKey) ?? firstEnabled;
  const frameRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<ActiveIndicator>();

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const resize = new ResizeObserver(update);
    const observedTabs = new Set<Element>();
    // React Aria can mount collection items after the first layout effect.
    const mutations = new MutationObserver(update);
    resize.observe(frame);
    mutations.observe(frame, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected', 'data-tone'] });
    update();
    return () => { resize.disconnect(); mutations.disconnect(); };

    function update() {
      const tabs = new Set(frame!.querySelectorAll('[role="tab"]'));
      tabs.forEach(tab => { if (!observedTabs.has(tab)) { observedTabs.add(tab); resize.observe(tab); } });
      observedTabs.forEach(tab => { if (!tabs.has(tab)) { observedTabs.delete(tab); resize.unobserve(tab); } });
      const selected = frame!.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!selected) { setIndicator(undefined); return; }
      const bounds = frame!.getBoundingClientRect();
      const rect = selected.getBoundingClientRect();
      const style = getComputedStyle(selected);
      const next = { x: rect.left - bounds.left, y: rect.top - bounds.top, width: rect.width, height: rect.height,
        radius: style.borderRadius, fill: style.getPropertyValue('--tab-fill').trim() };
      setIndicator(previous => previous && previous.x === next.x && previous.y === next.y
        && previous.width === next.width && previous.height === next.height && previous.radius === next.radius
        && previous.fill === next.fill ? previous : { ...next, animate: previous !== undefined });
    }
  }, [effectiveSelection, items, appearance]);

  const handleSelectionChange = (key: Key) => {
    const normalizedKey = normalizeSelection(key) ?? firstEnabled;
    if (selectedKey === undefined) setInternalSelection(normalizedKey);
    if (normalizedKey !== undefined) onSelectionChange?.(normalizedKey);
  };

  return (
    <AriaTabs
      aria-label={ariaLabel}
      selectedKey={effectiveSelection}
      onSelectionChange={handleSelectionChange}
      className={styles.tabs}
    >
      <div className={styles.listViewport}>
        <div ref={frameRef} className={styles.frame} data-indicator={indicator ? true : undefined}>
          <TabList aria-label={ariaLabel} className={styles.list} data-appearance={appearance}>
            {items.map((item) => (
              <Tab key={item.id} id={item.id} isDisabled={item.isDisabled} className={styles.tab}
                aria-label={appearance === 'icons' ? item.label : undefined}
                data-tone={item.tone}
                data-icon-only={appearance === 'icons' || undefined}>
                {appearance === 'icons'
                  ? <span className={styles.icon} aria-hidden="true" title={item.label}>
                    {effectiveSelection === item.id ? item.selectedIcon ?? item.icon : item.icon}
                  </span>
                  : <><span>{item.label}</span>
                    {item.count !== undefined && <span className={styles.count}>{item.count}</span>}</>}
              </Tab>
            ))}
          </TabList>
          <span aria-hidden="true" className={styles.activeIndicator} hidden={!indicator}
            data-animate={indicator?.animate || undefined}
            style={indicator ? { transform: `translate(${indicator.x}px, ${indicator.y}px)`, width: indicator.width,
              height: indicator.height, borderRadius: indicator.radius, background: indicator.fill } : undefined} />
        </div>
      </div>
      {items.map((item) => (
        <TabPanel key={item.id} id={item.id} className={styles.panel}>{item.children}</TabPanel>
      ))}
    </AriaTabs>
  );
}
