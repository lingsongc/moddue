// App view More page: shortcuts to features without a navigation slot, then the account and sync sections.
import { Button } from '../../../shared/components/Button/Button';
import { AccountSections } from '../../../shared/features/account/components/AccountSections';
import styles from './MorePage.module.css';

export function MorePage({ onOpenHandbook, onOpenManualTimetable }: { onOpenHandbook: () => void; onOpenManualTimetable: () => void }) {
  return (
    <div className={styles.page}>
      <div className={styles.shortcuts}>
        <Button onPress={onOpenHandbook}>Create Handbook</Button>
        <Button onPress={onOpenManualTimetable}>Manual timetable</Button>
      </div>
      <AccountSections />
    </div>
  );
}
