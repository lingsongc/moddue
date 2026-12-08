// Shared tabs with an indicator that follows the selected tab.
import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  SelectionIndicator,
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

  const handleSelectionChange = (key: Key) => {
    const normalizedKey = normalizeSelection(key) ?? firstEnabled;
    if (selectedKey === undefined) setInternalSelection(normalizedKey);
    if (normalizedKey !== undefined) onSelectionChange?.(normalizedKey);
  };

  return (
    <AriaTabs
      selectedKey={effectiveSelection}
      onSelectionChange={handleSelectionChange}
      className={styles.tabs}
    >
      <div className={styles.listViewport}>
        <div className={styles.frame}>
          <TabList aria-label={ariaLabel} className={styles.list} data-appearance={appearance}>
            {items.map((item) => (
              <Tab key={item.id} id={item.id} isDisabled={item.isDisabled} className={styles.tab}
                aria-label={appearance === 'icons' ? item.label : undefined}
                data-tone={item.tone}
                data-icon-only={appearance === 'icons' || undefined}>
                <SelectionIndicator className={styles.activeIndicator} />
                {appearance === 'icons'
                  ? <span className={styles.icon} aria-hidden="true" title={item.label}>
                    {effectiveSelection === item.id ? item.selectedIcon ?? item.icon : item.icon}
                  </span>
                  : <><span>{item.label}</span>
                    {item.count !== undefined && <span className={styles.count}>{item.count}</span>}</>}
              </Tab>
            ))}
          </TabList>
        </div>
      </div>
      {items.map((item) => (
        <TabPanel key={item.id} id={item.id} className={styles.panel}>{item.children}</TabPanel>
      ))}
    </AriaTabs>
  );
}
