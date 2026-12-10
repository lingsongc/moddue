// Welcome page shown full screen on a device with no Handbook, before first setup: what Moddue is in three points, Get
// started for setup, and Use my Google account to bring over data from another device, which skips setup when the
// account already has a Handbook.
import { useEffect, useRef, useState } from 'react';
import { Book, CloudSync, Smartphone } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { academicRepository } from '../../academic/data-access/academicStore';
import { accountConnection } from '../../account/accountConnectionStore';
import { syncNow } from '../../account/syncNowStore';
import { useAccountConnection } from '../../account/useAccountConnection';
import { restoreFromAccount } from '../restoreFromAccount';
import styles from './WelcomePage.module.css';

type WelcomePageProps = { onGetStarted: () => void; onRestored: () => void };

const points = [
  { icon: Smartphone, text: 'Works on this device without an account or internet.' },
  { icon: Book, text: 'A Handbook holds one semester or school year: its dates, modules and timetable.' },
  { icon: CloudSync, text: 'Connect a Google account at any time to sync between devices.' },
];

export function WelcomePage({ onGetStarted, onRestored }: WelcomePageProps) {
  const { state } = useAccountConnection();
  const [restoring, setRestoring] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // The app's navigation is gone on this full-screen page, so focus starts on its title.
  useEffect(() => title.current?.focus(), []);
  const connectionError = state.status === 'loading' ? undefined : state.error;

  const restore = async () => {
    setRestoring(true);
    setProblem(null);
    try {
      const result = await restoreFromAccount({
        connect: accountConnection.connect,
        connected: () => accountConnection.getState().status === 'connected',
        sync: syncNow.sync,
        syncState: syncNow.getState,
        openLatestHandbook: () => academicRepository.openLatestHandbook(),
      });
      if (result.kind === 'opened') onRestored();
      else if (result.kind === 'empty') onGetStarted();
      else if (result.kind === 'failed') setProblem(result.message);
    } catch {
      setProblem('Couldn’t bring over your data. Check your connection and try again, or get started on this device.');
    } finally {
      setRestoring(false);
    }
  };

  return <div className={styles.welcome}>
    <h1 ref={title} tabIndex={-1}>Welcome to Moddue</h1>
    <ul className={styles.points}>
      {points.map(({ icon: Icon, text }) => <li key={text}><span className={styles.icon} aria-hidden="true"><Icon size={24} /></span>{text}</li>)}
    </ul>
    <div role="status" aria-live="polite" className={styles.notices}>
      {(problem ?? connectionError) && <InlineNotice tone="error">{problem ?? connectionError}</InlineNotice>}
    </div>
    <div className={styles.actions}>
      <Button onPress={onGetStarted} isDisabled={restoring}>Get started</Button>
      <Button variant="tonal" onPress={() => void restore()} isPending={restoring}>Use my Google account</Button>
    </div>
  </div>;
}
