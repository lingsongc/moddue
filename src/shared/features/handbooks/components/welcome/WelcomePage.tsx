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
import { syncNow } from '../../../account/syncNowStore';
import { useAccountConnection } from '../../../account/useAccountConnection';
import { restoreFromAccount } from '../../restoreFromAccount';
import { WelcomeScenes } from './WelcomeScenes';
import styles from './WelcomePage.module.css';

type WelcomePageProps = { onGetStarted: () => void; onRestored: () => void };

const steps: { title: ReactNode; lede: string }[] = [
  { title: <>Welcome to <span className={styles.brandName}>Moddue</span></>,
    lede: 'Your whole semester in one place: deadlines, classes and notes for every module, organised by semester and school year.' },
  { title: 'Never miss a deadline.', lede: 'Add assignments, quizzes and exams to the right module. See what’s due today at a glance.' },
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
          <Button height={buttonHeight} width="100%" color="#ffffff" onColor="#1f1f1f" className={styles.google} icon={<GoogleMark />} isPending={restoring}
            onPress={() => void restore()}>Continue with Google</Button>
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

// Google's "G", in Google's own colours as its sign-in branding requires.
function GoogleMark() {
  return <svg viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>;
}
