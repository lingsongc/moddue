import { useEffect, useRef, useState, type FormEvent } from 'react';
import { TextField } from './components/Fields/TextField';
import { Button } from './components/Button/Button';
import { createTaskRepository } from './features/tasks/data-access/taskRepository';
import styles from './App.module.css';

const tasks = createTaskRepository();
const readError = 'Could not read local storage. Try saving again.';

export default function App() {
  const [title, setTitle] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const saveInFlight = useRef(false);
  const saveVersion = useRef(0);
  const countReadVersion = useRef(0);
  const pendingCountRefresh = useRef(false);
  const refreshCountRef = useRef<(() => void) | null>(null);
  const saveAttempt = useRef<{ title: string; id: string; createdAt: string } | null>(null);
  const lastSuccessfulCount = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const refreshCount = () => {
      if (saveInFlight.current) {
        pendingCountRefresh.current = true;
        return;
      }
      const readVersion = ++countReadVersion.current;
      const saveAtRead = saveVersion.current;
      tasks.count().then(count => {
        if (!active || readVersion !== countReadVersion.current || saveAtRead !== saveVersion.current) return;
        // A working read retracts an earlier read error, but never a save error that still applies to the typed title.
        setError(current => current === readError ? '' : current);
        if (count > 0 && count !== lastSuccessfulCount.current) {
          setMessage(`${count} ${count === 1 ? 'task' : 'tasks'} saved on this device.`);
        }
      }).catch(() => {
        if (active && readVersion === countReadVersion.current && saveAtRead === saveVersion.current && !saveInFlight.current) {
          setError(readError);
        }
      });
    };
    refreshCountRef.current = refreshCount;
    const unsubscribe = tasks.subscribe(refreshCount);
    refreshCount();
    return () => {
      active = false;
      unsubscribe();
      if (refreshCountRef.current === refreshCount) refreshCountRef.current = null;
    };
  }, []);

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveInFlight.current) return;
    if (!title.trim()) { setInvalid(true); return; }
    const submittedTitle = title;
    let attempt = saveAttempt.current;
    if (!attempt || attempt.title !== submittedTitle) {
      attempt = { title: submittedTitle, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      saveAttempt.current = attempt;
    }
    saveInFlight.current = true;
    lastSuccessfulCount.current = null;
    saveVersion.current += 1;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const count = await tasks.save({ id: attempt.id, title: submittedTitle, createdAt: attempt.createdAt });
      setTitle(current => current === submittedTitle ? '' : current);
      setInvalid(false);
      if (saveAttempt.current === attempt) saveAttempt.current = null;
      countReadVersion.current += 1;
      saveVersion.current += 1;
      lastSuccessfulCount.current = count;
      setMessage(`Saved on this device. ${count} ${count === 1 ? 'task' : 'tasks'} total.`);
    } catch {
      setError('Could not save on this device. Your title is still here; check available storage and retry.');
    } finally {
      saveInFlight.current = false;
      setSaving(false);
      if (pendingCountRefresh.current) {
        pendingCountRefresh.current = false;
        refreshCountRef.current?.();
      }
    }
  }

  return (
    <main className={styles.page}>
      <form className={styles.form} onSubmit={saveTask} noValidate aria-label="Create task">
        <TextField label="Title" placeholder="Task title" value={title}
          onChange={value => { setTitle(value); setInvalid(false); }}
          isInvalid={invalid} errorMessage="Enter a task title." />
        <div className={styles.actions}>
          <Button type="submit" isPending={saving}>Save</Button>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        <p className={styles.status} role="status">{message}</p>
      </form>
    </main>
  );
}
