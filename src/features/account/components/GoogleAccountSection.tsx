// Google account section on the More page: connection status with Connect, Reconnect and Disconnect.
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { useAccountConnection } from '../useAccountConnection';
import styles from './GoogleAccountSection.module.css';

export function GoogleAccountSection() {
  const { state, connect, disconnect } = useAccountConnection();
  const [pending, setPending] = useState<'connect' | 'disconnect' | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const section = useRef<HTMLElement>(null);
  const actedFromSection = useRef(false);

  // When the pressed button disappears, keep focus in the section instead of losing it to the page.
  useEffect(() => {
    if (!actedFromSection.current || section.current?.contains(document.activeElement)) return;
    actedFromSection.current = false;
    heading.current?.focus();
  }, [state.status, pending]);

  async function run(action: 'connect' | 'disconnect') {
    actedFromSection.current = true;
    setPending(action);
    try {
      await (action === 'connect' ? connect() : disconnect());
    } finally {
      setPending(null);
    }
  }

  const account = state.status === 'connected' || state.status === 'reconnect' ? state.account : null;
  const error = state.status === 'loading' ? undefined : state.error;

  return (
    <section ref={section} aria-labelledby="google-account-heading" className={styles.section}>
      <h2 ref={heading} id="google-account-heading" tabIndex={-1}>Google account</h2>
      <p>
        {state.status === 'loading' && 'Checking account…'}
        {state.status === 'disconnected' && 'Not connected. Everything stays on this device.'}
        {state.status === 'connected' && `Connected as ${state.account.email}.`}
        {state.status === 'reconnect' && `Connected as ${state.account.email}. Google access has ended; reconnect to sync.`}
      </p>
      <div role="status" aria-live="polite">
        {error && <InlineNotice tone="error">{error}</InlineNotice>}
      </div>
      {state.status !== 'loading' && <div className={styles.actions}>
        {state.status !== 'connected' && <Button onPress={() => void run('connect')}
          isPending={pending === 'connect'} isDisabled={pending === 'disconnect'}>
          {account ? 'Reconnect' : 'Connect Google'}
        </Button>}
        {account && <Button variant="outline" onPress={() => void run('disconnect')}
          isPending={pending === 'disconnect'} isDisabled={pending === 'connect'}>
          Disconnect
        </Button>}
      </div>}
    </section>
  );
}
