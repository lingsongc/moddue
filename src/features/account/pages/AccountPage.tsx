// Account page: the Google account section and, while an account is linked, the Sync section.
import { GoogleAccountSection } from '../components/GoogleAccountSection';
import { SyncNowSection } from '../components/SyncNowSection';
import { useAccountConnection } from '../useAccountConnection';
import styles from './AccountPage.module.css';

export function AccountPage() {
  const { state } = useAccountConnection();
  return (
    <div className={styles.page}>
      <GoogleAccountSection />
      {(state.status === 'connected' || state.status === 'reconnect') && <SyncNowSection canSync={state.status === 'connected'} />}
    </div>
  );
}
