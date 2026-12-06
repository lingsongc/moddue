// Mobile More page: shortcuts to features without a navigation slot, then the account and sync sections.
import { Button } from '../../../components/Button/Button';
import { AccountPage } from './AccountPage';
import styles from './MorePage.module.css';

export function MorePage({ onOpenHandbook, onOpenManualTimetable }: { onOpenHandbook: () => void; onOpenManualTimetable: () => void }) {
  return (
    <div className={styles.page}>
      <div className={styles.shortcuts}>
        <Button onPress={onOpenHandbook}>Create Handbook</Button>
        <Button onPress={onOpenManualTimetable}>Manual timetable</Button>
      </div>
      <AccountPage />
    </div>
  );
}
