// Loads what Handbook setup opens with: the details to start from (the period after the current Handbook, or the defaults
// when this device has no current Handbook), this device's unfinished draft to resume, if any, and the current and saved
// Handbooks for setup's warnings. Null while loading; a device that cannot read its Handbooks starts from the defaults.
import { useEffect, useState } from 'react';
import type { HandbookRecord } from '../academic/domain/academicRecords';
import { academicRepository } from '../academic/data-access/academicStore';
import { defaultSetupDetails, nextHandbookDetails, type SetupDetails } from './handbookPrefill';
import { parseSetupDraft, type SetupDraft } from './setupDraft';

export type SetupStart = { details: SetupDetails; draft: SetupDraft | null; current: HandbookRecord | null; handbooks: HandbookRecord[] };

export function useSetupStart(): SetupStart | null {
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
