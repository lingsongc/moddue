// Account sections shared by the web Account page and the app More page: the Google account section and, while an
// account is linked, the Sync section.
import { GoogleAccountSection } from './GoogleAccountSection';
import { SyncNowSection } from './SyncNowSection';
import { useAccountConnection } from '../useAccountConnection';
import styles from './AccountSections.module.css';

export function AccountSections() {
  const { state } = useAccountConnection();
  return (
    <div className={styles.sections}>
      <GoogleAccountSection />
      {(state.status === 'connected' || state.status === 'reconnect') && <SyncNowSection canSync={state.status === 'connected'} />}
    </div>
  );
}
