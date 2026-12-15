// Live event details with edit and delete: on their own in a web dialog or app bottom sheet, or as a body and footer that
// the calendar's day view shows in place of the day.
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { useNow } from '../../../time/useNow';
import { DetailsDescription, DetailsFooter, DetailsFrame, liveItem, type DetailsBodyProps, type DetailsFooterProps } from '../../entries/components/EntryDetailsParts';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { moduleDetailLabel } from '../../tasks/taskDetails';
import { useEventDetails } from '../../entries/useTaskList';
import { eventRangeText, eventStatus, eventStatusLabels } from '../eventDisplay';

type EventDetailsBodyProps = DetailsBodyProps & { eventId: string };
type EventDetailsFooterProps = DetailsFooterProps & { eventId: string };
type EventDetailsProps = EventDetailsFooterProps & Omit<EventDetailsBodyProps, 'onBack'> & { presentation: Presentation };

export function EventDetails({ presentation, ...props }: EventDetailsProps) {
  return <DialogOrSheet presentation={presentation} title="Event details" size="large" showCloseButton={false} isOpen
    onOpenChange={open => { if (!open) props.onClose(); }} footer={<EventDetailsFooter {...props} />}><EventDetailsBody {...props} /></DialogOrSheet>;
}

export function EventDetailsBody({ eventId, modules, busy, failure, onBack, onAction }: EventDetailsBodyProps) {
  const academicText = useAcademicTerminology();
  const now = useNow();
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  return <DetailsFrame kind="event" details={useEventDetails(eventId)} busy={busy} failure={failure} onBack={onBack}
    onReview={item => onAction({ kind: 'event', item }, 'review')}>{({ record }) => <>
    <div><dt>Title</dt><dd>{record.title}</dd></div>
    <div><dt>{academicText('Module')}</dt><dd>{moduleDetailLabel(record.moduleId, modules.find(module => module.id === record.moduleId), academicText('Module'))}</dd></div>
    <div><dt>When</dt><dd>{eventRangeText(record.when, { now, timeZone })}</dd></div>
    <div><dt>Status</dt><dd>{eventStatusLabels[eventStatus(record.when, now, timeZone)]}</dd></div>
    <DetailsDescription text={record.description} />
  </>}</DetailsFrame>;
}

export function EventDetailsFooter({ eventId, ...props }: EventDetailsFooterProps) {
  const live = liveItem(useEventDetails(eventId).query);
  return <DetailsFooter {...props} entry={live && { kind: 'event', item: live }} />;
}
