// More page: account and settings; for now the Google account connection and Sync now.
import { GoogleAccountSection } from '../components/GoogleAccountSection';
import { SyncNowSection } from '../components/SyncNowSection';
import { useAccountConnection } from '../useAccountConnection';
import styles from './MorePage.module.css';

export function MorePage() {
  const { state } = useAccountConnection();
  return (
    <div className={styles.page}>
      <GoogleAccountSection />
      {(state.status === 'connected' || state.status === 'reconnect') && <SyncNowSection canSync={state.status === 'connected'} />}
    </div>
  );
}
