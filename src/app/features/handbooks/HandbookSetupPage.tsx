// App view Handbook setup page: full-screen title bar and step markers above the setup form.
import { useEffect, useRef, useState } from 'react';
import { X } from '@keyline-icons/react';
import { Button } from '../../../shared/components/Button/Button';
import { Icon } from '../../../shared/components/Icon';
import { HandbookSetupForm } from '../../../shared/features/handbooks/components/HandbookSetupForm';
import { SetupSteps } from '../../../shared/features/handbooks/components/SetupSteps';
import styles from './HandbookSetupPage.module.css';

type HandbookSetupPageProps = { onCancel: () => void; onEnterTimetableManually: () => void };

export function HandbookSetupPage({ onCancel, onEnterTimetableManually }: HandbookSetupPageProps) {
  const [step, setStep] = useState(1);
  const title = useRef<HTMLHeadingElement>(null);
  // The app's navigation is gone in this full-screen flow, so focus starts on its title.
  useEffect(() => title.current?.focus(), []);

  return (
    <div className={styles.setup}>
      <header className={styles.topbar}>
        <h1 ref={title} tabIndex={-1}>Create Handbook</h1>
        <Button variant="text" icon={<Icon icon={X} />} onPress={onCancel}>Cancel</Button>
      </header>
      <SetupSteps current={step} orientation="horizontal" />
      <HandbookSetupForm step={step} onStepChange={setStep} onEnterTimetableManually={onEnterTimetableManually} />
    </div>
  );
}
