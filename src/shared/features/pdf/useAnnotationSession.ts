// The open PDF's annotation session, started when its pages are ready and closed with them.
import { useCallback, useRef, useState } from 'react';
import { openAnnotationSession, type AnnotationSession, type AnnotationSessionState } from './annotationSession';
import { annotationRepository } from './data-access/annotationStore';
import type { AnnotationRecord } from './domain/annotation';
import type { AnnotationView } from './engine/annotationView';
import { openPicture } from './data-access/pictureFiles';
import { createPdfPictures } from './pdfPictures';
import { attachmentRepository } from '../files/data-access/attachmentStore';
import { onConnectionChange } from '../files/transfers/connection';

const nothing: AnnotationSessionState = { problem: null, unsaved: false, isPdfDeleted: false };
const none: readonly AnnotationRecord[] = [];

const openPictures = () => createPdfPictures({
  async open(imageId) {
    const opened = await openPicture(imageId, { confirmed: false });
    return opened.outcome === 'ok' ? opened.contents : null;
  },
  subscribe(listener) {
    const stops = [attachmentRepository.subscribe(listener), onConnectionChange(type => { if (type !== 'none') listener(); })];
    return () => stops.forEach(stop => stop());
  },
});

export function useAnnotationSession(fileId: string) {
  const [state, setState] = useState(nothing);
  const [records, setRecords] = useState(none);
  const session = useRef<AnnotationSession>(null);
  const [pictures] = useState(openPictures);
  const connect = useCallback((view: AnnotationView) => {
    const opened = openAnnotationSession(view, {
      async read() {
        const [records, isPdfDeleted] = await Promise.all([annotationRepository.list(fileId), annotationRepository.isPdfDeleted(fileId)]);
        return { records, isPdfDeleted };
      },
      async save(changes, requestId) {
        const others = [];
        for (const change of changes) {
          const imageId = change.kind === 'create' ? change.record.imageId : null, contents = pictures.unsaved(imageId);
          if (change.kind !== 'create' || imageId === null || !contents) { others.push(change); continue; }
          await attachmentRepository.addPicture(change.record, contents);
          pictures.saved(imageId);
        }
        await annotationRepository.save(fileId, others, requestId);
      },
      subscribe: listener => annotationRepository.subscribe(fileId, listener),
      announce: annotationRepository.announce,
    });
    session.current = opened;
    const stopFollowing = pictures.follow();
    const stop = opened.subscribe(() => { setState(opened.state()); setRecords(opened.records()); });
    return () => {
      stop();
      stopFollowing();
      if (session.current === opened) {
        session.current = null;
        setState(nothing);
        setRecords(none);
      }
      void opened.close();
    };
  }, [fileId, pictures]);
  return {
    state, records, connect, pictures,
    hasUnsaved: useCallback(() => session.current?.state().unsaved ?? false, []),
    settled: async () => { await session.current?.settled(); },
    retry: () => session.current?.retry(),
    flush: useCallback(() => session.current?.flush(), []),
    setEditing: useCallback((id: string | null) => session.current?.setEditing(id), []),
  };
}
