// App view More page: shortcuts to features without a navigation slot, the dark mode switch, then the account and sync sections.
import { Button } from '../../../shared/components/Button/Button';
import { Switch } from '../../../shared/components/Switch/Switch';
import { AccountSections } from '../../../shared/features/account/components/AccountSections';
import { setTheme, useTheme } from '../../../shared/shell/themePreference';
import styles from './MorePage.module.css';

export function MorePage({ onOpenHandbook, onOpenManualTimetable }: { onOpenHandbook: () => void; onOpenManualTimetable: () => void }) {
  const theme = useTheme();
  return (
    <div className={styles.page}>
      <div className={styles.shortcuts}>
        <Button onPress={onOpenHandbook}>Create Handbook</Button>
        <Button onPress={onOpenManualTimetable}>Manual timetable</Button>
      </div>
      <Switch isSelected={theme === 'dark'} onChange={dark => setTheme(dark ? 'dark' : 'light')}>Dark mode</Switch>
      <AccountSections />
    </div>
  );
}
