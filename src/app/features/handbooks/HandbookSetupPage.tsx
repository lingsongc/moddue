// App view Handbook setup page: full-screen title bar and step markers above the setup form, or a step list beside it in the
// wide layout.
import { useEffect, useRef, useState } from 'react';
import { HandbookSetupForm } from '../../../shared/features/handbooks/components/HandbookSetupForm';
import { SetupSteps } from '../../../shared/features/handbooks/components/SetupSteps';
import { SetupCancelButton } from '../../../shared/features/handbooks/components/SetupCancelButton';
import { useSetupStart } from '../../../shared/features/handbooks/useSetupStart';
import type { AppLayout } from '../../layout/useAppLayout';
import styles from './HandbookSetupPage.module.css';

// First setup passes no onCancel: it has no Cancel, so it always ends with a Handbook. A New Handbook has Cancel and starts
// from the period after the current Handbook.
type HandbookSetupPageProps = { layout: AppLayout; onCancel?: () => void; onEnterTimetableManually: () => void; onSkipTimetable: () => void };

export function HandbookSetupPage({ layout, onCancel, onEnterTimetableManually, onSkipTimetable }: HandbookSetupPageProps) {
  const [chosenStep, setStep] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const start = useSetupStart();
  // A resumed draft reopens on the step it was left at.
  const step = chosenStep ?? start?.draft?.step ?? 1;
  const wide = layout === 'wide-app';
  const title = useRef<HTMLHeadingElement>(null);
  // The app's navigation is gone in this full-screen flow, so focus starts on its title.
  useEffect(() => title.current?.focus(), []);

  return (
    <div className={styles.setup} data-layout={layout}>
      <header className={styles.topbar}>
        <h1 ref={title} tabIndex={-1}>{onCancel ? 'New Handbook' : 'Create Handbook'}</h1>
        {onCancel && <SetupCancelButton started={started} onCancel={onCancel} />}
      </header>
      <div className={wide ? styles.workspace : undefined}>
        <aside className={wide ? styles.steps : undefined}><SetupSteps current={step} orientation={wide ? 'vertical' : 'horizontal'} /></aside>
        <div className={wide ? styles.content : undefined}>
          {start ? <HandbookSetupForm start={start} step={step} stickyActions={wide} onStepChange={setStep} onEnterTimetableManually={onEnterTimetableManually}
            onSkipTimetable={onSkipTimetable} onStartedChange={setStarted} />
            : <p role="status">Loading…</p>}
        </div>
      </div>
    </div>
  );
}
