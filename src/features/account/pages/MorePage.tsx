// More page with mobile setup shortcuts, Google account controls and sync.
import { Button } from '../../../components/Button/Button';
import { GoogleAccountSection } from '../components/GoogleAccountSection';
import { SyncNowSection } from '../components/SyncNowSection';
import { useAccountConnection } from '../useAccountConnection';
import styles from './MorePage.module.css';

export function MorePage({ onOpenHandbook, onOpenManualTimetable }: { onOpenHandbook: () => void; onOpenManualTimetable: () => void }) {
  const { state } = useAccountConnection();
  return (
    <div className={styles.page}>
      <div className={styles.mobileFeature}>
        <Button onPress={onOpenHandbook}>Create Handbook</Button>
        <Button onPress={onOpenManualTimetable}>Manual timetable</Button>
      </div>
      <GoogleAccountSection />
      {(state.status === 'connected' || state.status === 'reconnect') && <SyncNowSection canSync={state.status === 'connected'} />}
    </div>
  );
}
