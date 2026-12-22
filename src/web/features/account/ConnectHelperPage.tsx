// Sign-in helper page: asks Google for an access token and passes the result back to the app window that opened it.
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../shared/components/Button/Button';
import { InlineNotice } from '../../../shared/components/InlineNotice/InlineNotice';
import { loadGoogleOAuth, requestGoogleToken, type GoogleOAuth } from '../../../shared/sync/google/googleTokenClient';
import { helperChannelName, parseHelperMessage, sendHelperMessage, type HelperMessage } from '../../../shared/sync/google/webCredentials';
import styles from './ConnectHelperPage.module.css';

export function ConnectHelperPage({ nonce }: { nonce: string }) {
  const [api, setApi] = useState<GoogleOAuth>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const sent = useRef(false);
  const [finished, setFinished] = useState(false);
  const validSession = isValidSession(nonce);

  // The app waits for exactly one result, so send it once; closing the window early counts as cancelling.
  function send(message: HelperMessage) {
    if (sent.current) return;
    sent.current = true;
    setFinished(true);
    sendHelperMessage(nonce, message);
  }

  useEffect(() => {
    if (!validSession) return;
    const cancel = () => send({ type: 'error', reason: 'cancelled' });
    window.addEventListener('pagehide', cancel);
    return () => window.removeEventListener('pagehide', cancel);
  }, [nonce, validSession]);

  useEffect(() => {
    if (!validSession) return;
    let active = true;
    loadGoogleOAuth().then(loaded => { if (active) setApi(loaded); }, () => {
      if (!active) return;
      setProblem('Google couldn’t load. Check your connection, then try again from Moddue.');
      send({ type: 'error', reason: 'offline' });
    });
    return () => { active = false; };
  }, [nonce, validSession]);

  async function continueWithGoogle() {
    if (!api) return;
    setBusy(true);
    const message = parseHelperMessage(await requestGoogleToken(api), Date.now()) ?? { type: 'error', reason: 'failed' };
    send(message);
    window.close();
    // Some browsers refuse to close the window; tell the user what happened instead.
    setBusy(false);
    setProblem(message.type === 'grant' ? 'Done. You can close this window.' : 'Sign-in didn’t finish. You can close this window and try again from Moddue.');
  }

  return (
    <main className={styles.page}>
      <h1>Continue with Google</h1>
      <p>Moddue asks for your email, its own hidden folder in your Google Drive, and the files you save to or add from Drive. It can’t see your other files.</p>
      {validSession
        ? <Button onPress={() => void continueWithGoogle()} isDisabled={!api || finished} isPending={busy}>Continue with Google</Button>
        : <InlineNotice tone="error">Open this page from Moddue’s Continue with Google button.</InlineNotice>}
      <div role="status" aria-live="polite">{problem && <InlineNotice tone="info">{problem}</InlineNotice>}</div>
    </main>
  );
}

function isValidSession(nonce: string) {
  try { helperChannelName(nonce); return true; } catch { return false; }
}
