// Shared tabs, with text labels or icons only, and an indicator that follows the selected tab.
import type { ReactNode } from 'react';
import { useState } from 'react';
import {
  SelectionIndicator,
  Tab,
  TabList,
  TabPanel,
  Tabs as AriaTabs,
  Text,
  TextContext,
} from 'react-aria-components';
import { Tooltip } from '../Tooltip/Tooltip';
import styles from './Tabs.module.css';

type TabItem = {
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

type TabsProps = {
  'aria-label': string;
  selectedKey?: Key;
  defaultSelectedKey?: Key;
  onSelectionChange?: (key: Key) => void;
  toolbarStart?: ReactNode;
  toolbarEnd?: ReactNode;
  toolbarBottom?: ReactNode;
  /** For an owner that lays the panels out itself. A panel on its way out keeps the class, though not its role. */
  panelClassName?: string;
  align?: 'start' | 'end';
  /** Small is the compact size, for tight spaces. */
  size?: 'default' | 'small';
} & (
  | { iconOnly?: false; items: TabItem[]; /** Every tab as wide as the longest, filling the row in a narrow container. */ equalWidth?: boolean }
  // Icon-only tabs show nothing else, so each one needs an icon.
  | { iconOnly: true; items: (TabItem & { icon: ReactNode })[]; equalWidth?: never }
);
export function Tabs({
  'aria-label': ariaLabel, items, selectedKey, defaultSelectedKey,
  onSelectionChange, iconOnly, equalWidth, toolbarStart, toolbarEnd, toolbarBottom, align = 'start', size = 'default', panelClassName,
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

  const tabList = <div className={styles.listViewport} data-equal-width={equalWidth || undefined}>
        <div className={styles.frame}>
          <TabList aria-label={ariaLabel} className={styles.list} data-icon-only={iconOnly || undefined}>
            {items.map((item) => <Tooltip key={item.id} label={item.label} isDisabled={!iconOnly}>
              <Tab id={item.id} isDisabled={item.isDisabled} className={styles.tab}
                aria-label={iconOnly ? item.label : undefined}
                data-tone={item.tone}
                data-icon-only={iconOnly || undefined}>
                <SelectionIndicator className={styles.activeIndicator} />
                {iconOnly
                  ? <span className={styles.icon} aria-hidden="true">
                    {effectiveSelection === item.id ? item.selectedIcon ?? item.icon : item.icon}
                  </span>
                  : <><span>{item.label}</span>
                    {item.count !== undefined && <span className={styles.count}>{item.count}</span>}</>}
              </Tab>
            </Tooltip>)}
          </TabList>
        </div>
      </div>;

  return (
    <AriaTabs
      selectedKey={effectiveSelection}
      onSelectionChange={handleSelectionChange}
      className={styles.tabs}
      data-size={size}
    >
      {toolbarStart || toolbarEnd || align === 'end'
        ? <div className={styles.toolbar} data-align={align}>
          <TextContext.Provider value={{}}><Text elementType="div" className={styles.toolbarSlot}>{toolbarStart}</Text></TextContext.Provider>
          {tabList}
          <TextContext.Provider value={{}}><Text elementType="div" className={styles.toolbarSlot}>{toolbarEnd}</Text></TextContext.Provider>
        </div>
        : tabList}
      {toolbarBottom && <TextContext.Provider value={{}}><Text elementType="div" className={styles.toolbarBottom}>{toolbarBottom}</Text></TextContext.Provider>}
      {items.map((item) => (
        <TabPanel key={item.id} id={item.id} className={[styles.panel, panelClassName].filter(Boolean).join(' ')}>{item.children}</TabPanel>
      ))}
    </AriaTabs>
  );
}
