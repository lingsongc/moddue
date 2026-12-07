// Web view Handbook setup page: full-screen title bar and a step list beside the setup form, or step markers above it in the
// narrow layout.
import { useEffect, useRef, useState } from 'react';
import { X } from '@keyline-icons/react';
import { Button } from '../../../shared/components/Button/Button';
import { Icon } from '../../../shared/components/Icon';
import { HandbookSetupForm } from '../../../shared/features/handbooks/components/HandbookSetupForm';
import { SetupSteps } from '../../../shared/features/handbooks/components/SetupSteps';
import type { WebLayout } from '../../layout/useWebLayout';
import styles from './HandbookSetupPage.module.css';

type HandbookSetupPageProps = { layout: WebLayout; onCancel: () => void; onEnterTimetableManually: () => void };

export function HandbookSetupPage({ layout, onCancel, onEnterTimetableManually }: HandbookSetupPageProps) {
  const [step, setStep] = useState(1);
  const wide = layout === 'web';
  const title = useRef<HTMLHeadingElement>(null);
  // The app's navigation is gone in this full-screen flow, so focus starts on its title.
  useEffect(() => title.current?.focus(), []);

  return (
    <div className={styles.setup} data-layout={layout}>
      <header className={styles.topbar}>
        <h1 ref={title} tabIndex={-1}>Create Handbook</h1>
        <Button variant="text" icon={<Icon icon={X} />} onPress={onCancel}>Cancel</Button>
      </header>
      <div className={wide ? styles.workspace : undefined}>
        <aside className={wide ? styles.steps : undefined}><SetupSteps current={step} orientation={wide ? 'vertical' : 'horizontal'} /></aside>
        <div className={wide ? styles.content : undefined}>
          <HandbookSetupForm step={step} stickyActions={wide} onStepChange={setStep} onEnterTimetableManually={onEnterTimetableManually} />
        </div>
      </div>
    </div>
  );
}
