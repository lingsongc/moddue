// Tells which annotations the person is moving, resizing, erasing or typing in, or the library is still writing.
import type { AnnotationCapability } from '@embedpdf/react/annotation';
import { recordOfMark } from '../domain/drawingStrokes';
import type { AnnotationActivity } from './annotationView';

export function trackAnnotationActivity(annotation: AnnotationCapability, erasing: () => string[]): { activity: AnnotationActivity; stop(): void } {
  const listeners = new Set<() => void>();
  let someoneWaits = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const busy = () => {
    const editing = annotation.text.getEditing();
    const selected = annotation.selection.getSelected();
    // The library gives a selection no place for a menu while it is being moved or resized.
    const isDragging = selected.length > 0 && annotation.selection.getAnchor() === null;
    const ids = [...editing ? [editing] : [], ...isDragging ? selected : [], ...annotation.list().filter(item => annotation.isPending(item.ref))]
      .flatMap(({ nm }) => nm ? [nm] : []).concat(erasing());
    someoneWaits ||= ids.length > 0;
    return new Set(ids.map(name => recordOfMark(name).id));
  };
  // The library reports a finished change just after these events, so looking waits until then.
  const check = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!someoneWaits) return;
      someoneWaits = false;
      if (busy().size === 0) listeners.forEach(listener => listener());
    });
  };
  const stops = [annotation.onCreated(check), annotation.onUpdated(check), annotation.onDeleted(check), annotation.onWriteFailed(check),
    annotation.onEditingChanged(check), annotation.onSelectionChanged(check)];
  // A move that is cancelled, or ends where it began, changes nothing the library reports.
  const inputs = ['pointerup', 'pointercancel', 'keyup'];
  inputs.forEach(name => window.addEventListener(name, check, true));

  return {
    activity: {
      busy,
      onIdle(listener) {
        listeners.add(listener);
        return () => { listeners.delete(listener); };
      },
      allowEditing: allowed => { annotation.updateSettings({ editable: allowed }); },
    },
    stop() {
      clearTimeout(timer);
      stops.forEach(stop => stop());
      inputs.forEach(name => window.removeEventListener(name, check, true));
    },
  };
}
