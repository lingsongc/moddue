// Web view Handbook setup page: full-screen title bar and a step list beside the setup form, or step markers above it in the
// narrow layout.
import { HandbookSetupForm } from '../../../shared/features/handbooks/components/HandbookSetupForm';
import { SetupSteps } from '../../../shared/features/handbooks/components/SetupSteps';
import { SetupCancelButton } from '../../../shared/features/handbooks/components/SetupCancelButton';
import { useSetupPage } from '../../../shared/features/handbooks/useSetupPage';
import type { WebLayout } from '../../layout/useWebLayout';
import styles from './HandbookSetupPage.module.css';

// Where and how this view reads a timetable image.
const timetableUpload = { serviceUrl: '', presentation: 'dialog', canDrop: true } as const;

type HandbookSetupPageProps = { layout: WebLayout; onCancel?: () => void; onEnterTimetableManually: () => void; onSkipTimetable: () => void };

export function HandbookSetupPage({ layout, onCancel, onEnterTimetableManually, onSkipTimetable }: HandbookSetupPageProps) {
  const { start, step, setStep, started, setStarted, title, titleRef } = useSetupPage(onCancel);
  const wide = layout === 'web';

  return (
    <div className={styles.setup} data-layout={layout}>
      <header className={styles.topbar}>
        <h1 ref={titleRef} tabIndex={-1}>{title}</h1>
      </header>
      <div className={styles.workspace}>
        <aside className={wide ? styles.steps : undefined}><SetupSteps current={step} orientation={wide ? 'vertical' : 'horizontal'} /></aside>
        <div className={wide ? styles.content : undefined}>
          {onCancel && <div className={styles.cancel}><SetupCancelButton started={started} onCancel={onCancel} /></div>}
          {start ? <HandbookSetupForm start={start} step={step} stickyActions={wide} onStepChange={setStep} onEnterTimetableManually={onEnterTimetableManually}
            timetableUpload={timetableUpload} onSkipTimetable={onSkipTimetable} onStartedChange={setStarted} />
            : <p role="status">Loading…</p>}
        </div>
      </div>
    </div>
  );
}
