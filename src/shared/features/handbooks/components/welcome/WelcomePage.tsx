// Welcome page shown full screen on a device with no Handbook, before first setup: four steps on what Moddue does,
// then a choice. Continue with Google brings over data from another device and skips setup when the account already
// has a Handbook; Continue on this device opens first setup. The stage sits beside the panel when the window is wide
// and above it when narrow.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { ArrowLeft, ArrowRight } from '@keyline-icons/react';
import { Button } from '../../../../components/Button/Button';
import { InlineNotice } from '../../../../components/InlineNotice/InlineNotice';
import { useWideWindow } from '../../../../shell/useWideWindow';
import { academicRepository } from '../../../academic/data-access/academicStore';
import { accountConnection } from '../../../account/accountConnectionStore';
import { GoogleButton } from '../../../account/components/GoogleButton';
import { syncNow } from '../../../account/syncNowStore';
import { useAccountConnection } from '../../../account/useAccountConnection';
import { restoreFromAccount } from '../../restoreFromAccount';
import { WelcomeScenes } from './WelcomeScenes';
import styles from './WelcomePage.module.css';

type WelcomePageProps = { onGetStarted: () => void; onRestored: () => void };

const steps: { title: ReactNode; lede: string }[] = [
  { title: <>Welcome to <span className={styles.brandName}>Moddue</span></>,
    lede: 'Your whole semester in one place: deadlines, classes and notes, organised by semester and school year.' },
  { title: 'Never miss a deadline.', lede: 'Keep assignments, quizzes and exams organised. See what’s due today at a glance.' },
  { title: 'Your week, already sorted.', lede: 'Enter your classes once. Odd weeks, even weeks and recess are handled for you.' },
  { title: 'Sync between devices', lede: 'Connect your Google account and your phone, tablet and laptop stay in step, even after time offline.' },
  { title: 'How do you want to start?', lede: 'Bring over what’s already in your Google account, or start fresh on this device. You can connect Google any time later.' },
];
const last = steps.length - 1;
const buttonHeight = 52;

export function WelcomePage({ onGetStarted, onRestored }: WelcomePageProps) {
  const wide = useWideWindow();
  const { state } = useAccountConnection();
  const [step, setStep] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const connectionError = state.status === 'loading' ? undefined : state.error;
  const error = problem ?? connectionError;

  // The app's navigation is gone on this full-screen page, so focus starts on the title. Reaching the choice removes
  // Next and hides Skip, so focus moves to the title there too.
  useEffect(() => {
    if (step === 0 || step === last) title.current?.focus();
  }, [step]);

  const goTo = (target: number) => setStep(Math.max(0, Math.min(last, target)));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowRight') goTo(step + 1);
    if (event.key === 'ArrowLeft') goTo(step - 1);
  };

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
      setProblem('Couldn’t bring over your data. Check your connection and try again, or continue on this device.');
    } finally {
      setRestoring(false);
    }
  };

  return <main className={styles.welcome} data-layout={wide ? 'wide' : 'narrow'} onKeyDown={onKeyDown}>
    <WelcomeScenes step={step} onSwipe={direction => goTo(step + direction)} />
    <section className={styles.panel} aria-label="Welcome">
      <div className={styles.top}>
        <span className={`${styles.brand} ${step === 0 ? styles.hidden : ''}`}><img src="/moddue-logo.svg" alt="" />Moddue</span>
        <Button variant="plain" color="var(--text-secondary)" className={`${styles.skip} ${step === last ? styles.hidden : ''}`}
          onPress={() => goTo(last)}>Skip</Button>
      </div>
      {/* Every step's text is laid out in one cell, so the text area keeps the height of the longest step and nothing below it moves. */}
      <div className={styles.copy}>
        {steps.map((copy, i) => i !== step && <div key={i} className={styles.sizer} aria-hidden="true">
          <p className={styles.title}>{copy.title}</p><p className={styles.lede}>{copy.lede}</p>
        </div>)}
        <div className={styles.current} aria-live="polite">
          <div key={step} className={styles.entrance}>
            <h1 ref={title} tabIndex={-1} className={styles.title}>{steps[step].title}</h1>
            <p className={styles.lede}>{steps[step].lede}</p>
          </div>
        </div>
      </div>
      <nav className={styles.dots} aria-label="Welcome steps">
        {steps.map((_, i) => <AriaButton key={i} className={styles.dot} aria-label={`Step ${i + 1} of ${steps.length}`}
          aria-current={i === step ? 'step' : undefined} onPress={() => goTo(i)} />)}
      </nav>
      <div className={styles.notices}>
        {step === last && error && <InlineNotice tone="error" announcement="polite">{error}</InlineNotice>}
        {step === last && <p className={styles.legal}>By continuing, you agree to Moddue’s Terms of Service and Privacy Policy.</p>}
      </div>
      <div className={styles.actions}>
        {step === last ? <>
          <GoogleButton height={buttonHeight} width="100%" isPending={restoring} onPress={() => void restore()} />
          <Button variant="outline" height={buttonHeight} width="100%" color="var(--text-primary)" className={styles.device} isDisabled={restoring}
            onPress={onGetStarted}>Continue on this device</Button>
        </> : <div className={styles.stepButtons}>
          {step > 0 && <Button key="back" variant="tonal" height={buttonHeight} iconOnly icon={<ArrowLeft />} aria-label="Back" onPress={() => goTo(step - 1)} />}
          <Button key="next" height={buttonHeight} className={styles.next} icon={<ArrowRight />} iconPosition="right"
            onPress={() => goTo(step + 1)}>{step === 0 ? 'Get started' : 'Next'}</Button>
        </div>}
      </div>
    </section>
  </main>;
}
