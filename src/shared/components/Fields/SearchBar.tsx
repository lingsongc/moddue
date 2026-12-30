// Shared search bar built on React Aria's SearchField: a search icon, the text with a placeholder and no visible label,
// and a clear button once something is typed. Escape also clears it.
import type { ReactNode } from 'react';
import { Button, Input, SearchField, type SearchFieldProps } from 'react-aria-components';
import { Search, X } from '@keyline-icons/react';
import styles from './Fields.module.css';

type SearchBarProps = Omit<SearchFieldProps, 'children' | 'className' | 'aria-label'> & {
  /** Shown in the empty field, and its accessible name unless one is given. */
  placeholder: string;
  'aria-label'?: string;
  /** Shown at the end of the field in place of the clear button, such as how many were found. */
  trailing?: ReactNode;
};

export function SearchBar({ placeholder, 'aria-label': name = placeholder, trailing, ...props }: SearchBarProps) {
  return (
    <SearchField {...props} aria-label={name} className={styles.searchField}>
      {({ isEmpty, isDisabled }) => (
        <div className={`${styles.control} ${styles.searchControl}`}>
          <Search size={20} aria-hidden="true" className={styles.searchIcon} />
          <Input className={styles.searchInput} placeholder={placeholder} />
          {trailing ?? (!isEmpty && <Button className={styles.iconButton} aria-label="Clear search" isDisabled={isDisabled}>
            <X size={20} aria-hidden="true" />
          </Button>)}
        </div>
      )}
    </SearchField>
  );
}
