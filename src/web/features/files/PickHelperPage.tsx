// The helper window for Add from Google Drive: shows Google's file picker and passes the choice back to the Moddue window
// that opened it. Closing it early picks nothing.
import { useEffect, useState } from 'react';
import { InlineNotice } from '../../../shared/components/InlineNotice/InlineNotice';
import { openPickSession, type PickOutcome } from '../../../shared/features/files/drivePicker';
import { loadGooglePicker, showGooglePicker } from './googlePicker';
import styles from '../account/ConnectHelperPage.module.css';

export function PickHelperPage({ nonce }: { nonce: string }) {
  const [problem, setProblem] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    let session: ReturnType<typeof openPickSession>;
    const finish = (outcome: PickOutcome) => {
      if (!active) return;
      session.finish(outcome);
      if (outcome.type === 'failed') setProblem('Google Drive couldn’t open. Close this window, then try again from Moddue.');
      else if (outcome.type === 'cancelled') leave();
    };
    const leave = () => {
      window.close();
      // Some browsers refuse to close the window.
      setDone(true);
    };
    const picker = loadGooglePicker();
    try {
      session = openPickSession(nonce, {
        onToken: accessToken => {
          picker.then(api => { if (active) showGooglePicker(api, accessToken, finish); }).catch(() => finish({ type: 'failed' }));
        },
        onReceived: leave,
        onNoReply: () => setProblem('Moddue is no longer waiting for this window. Close it, then choose Add from Google Drive again.'),
      });
    } catch {
      picker.catch(() => {});
      setProblem('Open this page from Moddue’s Add from Google Drive.');
      return;
    }
    const closing = () => session.finish({ type: 'cancelled' });
    window.addEventListener('pagehide', closing);
    picker.then(() => { if (active) session.ready(); }, () => finish({ type: 'failed' }));
    return () => {
      active = false;
      window.removeEventListener('pagehide', closing);
      session.close();
    };
  }, [nonce]);

  return <main className={styles.page}>
    <h1>Add from Google Drive</h1>
    {problem ? <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>
      : <p role="status">{done ? 'Done. You can close this window.' : 'Opening Google Drive…'}</p>}
  </main>;
}
