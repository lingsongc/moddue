// The state both views' full-screen Handbook setup pages share: what setup opens with, the current step, whether the
// draft is started (for Cancel), the title, and focus starting on it.
import { useEffect, useRef, useState } from 'react';
import type { HandbookRecord } from '../academic/domain/academicRecords';
import { academicRepository } from '../academic/data-access/academicStore';
import { defaultSetupDetails, nextHandbookDetails, type SetupDetails } from './handbookPrefill';
import { parseSetupDraft, type SetupDraft } from './setupDraft';

export type SetupStart = { details: SetupDetails; draft: SetupDraft | null; current: HandbookRecord | null; handbooks: HandbookRecord[] };

// First setup passes no onCancel: it has no Cancel, so it always ends with a Handbook. A New Handbook has Cancel; opened
// without a current Handbook, from an empty state, it is titled Create Handbook too.
export function useSetupPage(onCancel: (() => void) | undefined) {
  const [chosenStep, setStep] = useState<number | null>(null);
  const [started, setStarted] = useState(false);
  const start = useSetupStart();
  const titleRef = useRef<HTMLHeadingElement>(null);
  // The app's navigation is gone in this full-screen flow, so focus starts on its title.
  useEffect(() => titleRef.current?.focus(), []);
  return {
    start,
    step: chosenStep ?? start?.draft?.step ?? 1,
    setStep,
    started,
    setStarted,
    title: onCancel && (!start || start.current) ? 'New Handbook' : 'Create Handbook',
    titleRef,
  };
}

// What setup opens with: the details to start from (the period after the current Handbook, or the defaults when this
// device has no current Handbook), this device's unfinished draft to resume, if any, and the current and saved Handbooks
// for setup's warnings. Null while loading; a device that cannot read its Handbooks starts from the defaults.
function useSetupStart(): SetupStart | null {
  const [start, setStart] = useState<SetupStart | null>(null);
  useEffect(() => {
    let active = true;
    Promise.all([academicRepository.currentHandbook(), academicRepository.listHandbooks(), academicRepository.loadSetupDraft()])
      .then(([open, handbooks, stored]): SetupStart => {
        const current = open?.handbook ?? null;
        return { details: current ? nextHandbookDetails(current) : defaultSetupDetails, draft: parseSetupDraft(stored), current, handbooks };
      }, (): SetupStart => ({ details: defaultSetupDetails, draft: null, current: null, handbooks: [] }))
      .then(result => { if (active) setStart(result); });
    return () => { active = false; };
  }, []);
  return start;
}
