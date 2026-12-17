// Upload timetable: a large box to choose (or, on the web, drop) a timetable image with a preview, and a Parse button that
// shrinks the image on this device and has the parsing service read it for the open Handbook's education level. The result
// is summarised in a dialog or sheet; Continue and Edit manually save it to the Handbook, Upload another discards it.
// Reading is offered for university Handbooks only, and Parse waits for a tick confirming the user is 18 or older, which
// is remembered on this device. An NUS Handbook can also import a NUSMods share link, which opens the same summary.
import { useEffect, useState } from 'react';
import { Button as AriaButton, DropZone, FileTrigger } from 'react-aria-components';
import { ImagePlus, Link, Sparkles } from '@keyline-icons/react';
import { Button } from '../../../components/Button/Button';
import { Checkbox } from '../../../components/Checkbox/Checkbox';
import { TextField } from '../../../components/Fields/TextField';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { InlineNotice } from '../../../components/InlineNotice/InlineNotice';
import { academicRepository } from '../../academic/data-access/academicStore';
import type { SavedTimetable } from '../../academic/data-access/academicRepository';
import { isInstitutionLevel, schoolOf } from '../../handbooks/schools';
import { useAcademicTerminology } from '../../handbooks/academicTerminology';
import { isOfferedParseLevel, isParseLevel, isParseSchool, type ParseSchool } from '../parsingContract';
import { importNusmodsLink, nusmodsFailureMessage, type NusmodsExam } from '../nusmodsImport';
import { examSummary, saveNusmodsExams } from '../saveNusmodsExams';
import { taskRepository } from '../../tasks/data-access/taskStore';
import { loadAdultConfirmed, saveAdultConfirmed } from '../parsingAge';
import { parsingDeviceId } from '../parsingDeviceId';
import type { ParsingDraft } from '../parsingDraft';
import { clearPendingParse, loadPendingParse, savePendingParse } from '../pendingParse';
import { prepareTimetableImage } from '../prepareTimetableImage';
import { parseFailureMessage, requestTimetableParse } from '../requestTimetableParse';
import { describeImport, saveParsedTimetable } from '../saveParsedTimetable';
import styles from './UploadTimetablePanel.module.css';

type UploadTimetablePanelProps = {
  // Where the parsing service is: the page's own origin on the web, the hosted site in the Android app.
  serviceUrl: string;
  presentation: Presentation;
  canDrop: boolean;
  // Leaves for the app once the parsed timetable is saved, or opens Manual timetable to change it.
  onContinue: () => void;
  onEditManually: () => void;
  onEnterManually: () => void;
  onCreateHandbook?: () => void;
};
type Loaded = { status: 'loading' } | { status: 'failed' } | { status: 'no-handbook' } | { status: 'ready'; timetable: SavedTimetable };

const imageErrors = {
  unreadable: 'This file couldn’t be opened as an image. Choose a screenshot or photo of your timetable.',
  too_large: 'This image couldn’t be made small enough to send. Try a screenshot of just the timetable.',
} as const;
const loadError = 'Couldn’t open your Handbook on this device. Reload to try again.';
const saveError = 'Couldn’t save on this device. Check available storage and try again.';
const notOffered = 'Reading a timetable from an image is only available for university Handbooks. Enter your timetable manually.';

export function UploadTimetablePanel({ serviceUrl, presentation, canDrop, onContinue, onEditManually, onEnterManually, onCreateHandbook }: UploadTimetablePanelProps) {
  const academicText = useAcademicTerminology();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsingDraft | null>(null);
  const [adult, setAdult] = useState(loadAdultConfirmed);
  const [link, setLink] = useState('');
  const [linkProblem, setLinkProblem] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  // Whether the open result came from a NUSMods link rather than an image, so discarding it reads Try again.
  const [fromLink, setFromLink] = useState(false);
  // Final exams read from the link; kept only while its result is open.
  const [exams, setExams] = useState<NusmodsExam[]>([]);

  useEffect(() => {
    let active = true;
    academicRepository.loadTimetable().then(
      timetable => {
        if (!active) return;
        if (!timetable) { setLoaded({ status: 'no-handbook' }); return; }
        // A reading kept from before a reload comes back as the result, so it isn't read again.
        setParsed(loadPendingParse(timetable.handbook.id));
        setLoaded({ status: 'ready', timetable });
      },
      () => { if (active) setLoaded({ status: 'failed' }); },
    );
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!file) { setPreviewUrl(null); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (loaded.status === 'loading') return <p role="status">Loading…</p>;
  if (loaded.status === 'failed') return <InlineNotice tone="error">{loadError}</InlineNotice>;
  if (loaded.status === 'no-handbook') return <div className={styles.panel}>
    <InlineNotice tone="info">Create a Handbook before uploading your timetable. Its classes are saved to that Handbook.</InlineNotice>
    {onCreateHandbook && <div><Button onPress={onCreateHandbook}>Create Handbook</Button></div>}
  </div>;

  const { timetable } = loaded;
  const { handbook } = timetable;
  const level = handbook.educationLevel;
  const busy = reading || saving || importing;
  const offersNusmods = level === 'university' && handbook.institution === 'nus';

  if (!isOfferedParseLevel(level)) return <div className={styles.panel}>
    <InlineNotice tone="info">{notOffered}</InlineNotice>
    <div className={styles.actions}><Button onPress={onEnterManually}>Enter manually</Button></div>
  </div>;

  const choose = (chosen: File | null | undefined) => {
    if (!chosen) return;
    if (!chosen.type.startsWith('image/')) { setProblem(imageErrors.unreadable); return; }
    setFile(chosen);
    setProblem(null);
  };
  const drop = async (items: { kind: string; getFile?: () => Promise<File> }[]) => {
    const item = items.find(entry => entry.kind === 'file');
    choose(item?.getFile ? await item.getFile() : null);
  };

  const confirmAdult = (confirmed: boolean) => {
    saveAdultConfirmed(confirmed);
    setAdult(confirmed);
  };
  const parse = async () => {
    if (!file || !adult || busy || !isParseLevel(level)) return;
    setReading(true);
    setProblem(null);
    const prepared = await prepareTimetableImage(file);
    if (!prepared.ok) { setReading(false); setProblem(imageErrors[prepared.reason]); return; }
    const schoolId = isInstitutionLevel(level) ? schoolOf(level, handbook.institution ?? null)?.id ?? null : null;
    const school: ParseSchool | null = schoolId && isParseSchool(schoolId) ? schoolId : null;
    const outcome = await requestTimetableParse({ jpeg: prepared.jpeg, level, school, deviceId: parsingDeviceId(), baseUrl: serviceUrl });
    setReading(false);
    if (!outcome.ok) { setProblem(parseFailureMessage(outcome.failure)); return; }
    // Kept so a reload doesn't lose the result; if storage refuses, the dialog still works this time.
    savePendingParse(handbook.id, outcome.draft);
    setFromLink(false);
    setExams([]);
    setParsed(outcome.draft);
  };

  const importLink = async () => {
    if (busy) return;
    if (!link.trim()) { setLinkProblem('Paste your NUSMods link.'); return; }
    setImporting(true);
    setLinkProblem(null);
    const outcome = await importNusmodsLink(link, handbook);
    setImporting(false);
    if (!outcome.ok) { setLinkProblem(nusmodsFailureMessage(outcome.failure, outcome.module, handbook)); return; }
    savePendingParse(handbook.id, outcome.draft);
    setFromLink(true);
    setExams(outcome.exams);
    setParsed(outcome.draft);
  };

  const uploadAnother = () => {
    if (saving) return;
    clearPendingParse();
    setParsed(null);
    setExams([]);
  };
  // Saves what can be saved as read. Anything that can't (a university module with no code) is left for review in
  // Manual timetable, so the user ends up there whichever button they pressed.
  const accept = async (leaveTo: () => void) => {
    if (!parsed || saving) return;
    setSaving(true);
    try {
      const { left } = await saveParsedTimetable(timetable, parsed, input => academicRepository.saveModule(input));
      if (exams.length) await saveNusmodsExams(exams, (await academicRepository.loadTimetable())?.modules ?? [], taskRepository);
      if (left) savePendingParse(handbook.id, left);
      else clearPendingParse();
      leaveTo = left ? onEditManually : leaveTo;
    } catch {
      setSaving(false);
      setProblem(saveError);
      return;
    }
    setSaving(false);
    setParsed(null);
    setExams([]);
    leaveTo();
  };

  const rows = parsed ? describeImport(timetable, parsed) : [];
  const footer = <>
    <Button variant="plain" isDisabled={saving} onPress={uploadAnother}>{fromLink ? 'Try again' : 'Upload another'}</Button>
    <Button variant="plain" isDisabled={saving} onPress={() => { void accept(onEditManually); }}>Edit manually</Button>
    <Button isPending={saving} onPress={() => { void accept(onContinue); }}>Continue</Button>
  </>;
  const zone = <FileTrigger acceptedFileTypes={['image/*']} onSelect={files => choose(files?.[0])}>
    <AriaButton className={styles.zoneButton} isDisabled={busy}>
      {previewUrl
        ? <>
          <img className={styles.preview} src={previewUrl} alt="Preview of your timetable" />
          <span className={styles.hint}>Choose a different image</span>
        </>
        : <>
          <ImagePlus size={32} aria-hidden="true" />
          <span className={styles.prompt}>Choose your timetable image</span>
          <span className={styles.hint}>{canDrop ? 'Click to browse, or drop an image here' : 'Tap to choose a screenshot or take a photo'}</span>
        </>}
    </AriaButton>
  </FileTrigger>;

  return <div className={styles.panel}>
    <p className={styles.intro}>
      Upload a screenshot of your timetable. Google Gemini may use it to improve Google’s services.
    </p>
    {problem && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
    {canDrop
      ? <DropZone className={styles.zone} aria-label="Drop a timetable image" isDisabled={busy} onDrop={event => { void drop(event.items); }}>{zone}</DropZone>
      : <div className={styles.zone}>{zone}</div>}
    <Checkbox isSelected={adult} isDisabled={busy} onChange={confirmAdult}>I’m 18 or older (Google Gemini requires it)</Checkbox>
    <div className={`${styles.actions} ${styles.end}`}>
      <Button variant="plain" isDisabled={busy} onPress={onEnterManually}>Enter manually instead</Button>
      <Button icon={<Sparkles />} isDisabled={!file || !adult || importing} isPending={reading} onPress={() => { void parse(); }}>Parse</Button>
    </div>
    {offersNusmods && <section className={styles.nusmods} aria-labelledby="nusmods-heading">
      <h3 id="nusmods-heading" className={styles.nusmodsHeading}>Use a NUSMods link?</h3>
      <div className={styles.nusmodsRow}>
        {/* Required for Import only, so an empty field never stops the setup form. */}
        <TextField label="NUSMods link" validationBehavior="aria" type="url" value={link} isDisabled={busy}
          isInvalid={linkProblem !== null} errorMessage={linkProblem ?? undefined}
          onChange={value => { setLink(value); setLinkProblem(null); }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void importLink(); } }} />
        <Button icon={<Link />} isPending={importing} isDisabled={reading || saving} onPress={() => { void importLink(); }}>Import</Button>
      </div>
    </section>}
    <DialogOrSheet presentation={presentation} isOpen={parsed !== null} onOpenChange={open => { if (!open) uploadAnother(); }}
      size="large" title={academicText('Modules found')} footer={footer}>
      {problem && parsed && <InlineNotice tone="error" announcement="assertive">{problem}</InlineNotice>}
      <ul className={styles.results}>
        {rows.map((row, index) => <li key={index} className={styles.result}>
          <span className={styles.resultTitle}>{row.title}</span>
          <span className={styles.resultCounts}>{row.counts}</span>
          <span className={styles.resultNote}>{row.note}</span>
        </li>)}
      </ul>
      {exams.length > 0 && <section aria-labelledby="exams-found-heading" className={styles.examsFound}>
        <h3 id="exams-found-heading" className={styles.examsFoundTitle}>Final exams found</h3>
        <ul className={styles.results}>{exams.map(exam => <li key={exam.code} className={styles.result}>
          <span className={styles.resultTitle}>{examSummary(exam)}</span></li>)}</ul>
      </section>}
    </DialogOrSheet>
  </div>;
}
