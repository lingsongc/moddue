// The open PDF's annotation session, started when its pages are ready and closed with them.
import { useCallback, useRef, useState } from 'react';
import { openAnnotationSession, type AnnotationSession, type AnnotationSessionState } from './annotationSession';
import { annotationRepository } from './data-access/annotationStore';
import type { AnnotationRecord } from './domain/annotation';
import type { AnnotationView } from './engine/annotationView';

const nothing: AnnotationSessionState = { problem: null, unsaved: false, isPdfDeleted: false };
const none: readonly AnnotationRecord[] = [];

export function useAnnotationSession(fileId: string) {
  const [state, setState] = useState(nothing);
  const [records, setRecords] = useState(none);
  const session = useRef<AnnotationSession>(null);
  const connect = useCallback((view: AnnotationView) => {
    const opened = openAnnotationSession(view, {
      async read() {
        const [records, isPdfDeleted] = await Promise.all([annotationRepository.list(fileId), annotationRepository.isPdfDeleted(fileId)]);
        return { records, isPdfDeleted };
      },
      save: (changes, requestId) => annotationRepository.save(fileId, changes, requestId),
      subscribe: listener => annotationRepository.subscribe(fileId, listener),
      announce: annotationRepository.announce,
    });
    session.current = opened;
    const stop = opened.subscribe(() => { setState(opened.state()); setRecords(opened.records()); });
    return () => {
      stop();
      if (session.current === opened) {
        session.current = null;
        setState(nothing);
        setRecords(none);
      }
      void opened.close();
    };
  }, [fileId]);
  return {
    state, records, connect,
    hasUnsaved: useCallback(() => session.current?.state().unsaved ?? false, []),
    settled: async () => { await session.current?.settled(); },
    retry: () => session.current?.retry(),
    flush: useCallback(() => session.current?.flush(), []),
    setEditing: useCallback((id: string | null) => session.current?.setEditing(id), []),
  };
}
