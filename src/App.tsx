import { useEffect, useRef, useState, type FormEvent } from 'react';
import { TextField } from './components/Fields/TextField';
import { Button } from './components/Button/Button';
import { createTaskRepository } from './features/tasks/data-access/taskRepository';
import styles from './App.module.css';

const tasks = createTaskRepository();

export default function App() {
  const [title, setTitle] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const saveInFlight = useRef(false);
  const saveVersion = useRef(0);

  useEffect(() => {
    let active = true;
    const version = saveVersion.current;
    tasks.count().then(count => {
      if (active && version === saveVersion.current && count > 0) {
        setMessage(`${count} ${count === 1 ? 'task' : 'tasks'} saved on this device.`);
      }
    }).catch(() => {
      if (active && version === saveVersion.current) setError('Could not read local storage. Try saving again.');
    });
    return () => { active = false; };
  }, []);

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saveInFlight.current) return;
    if (!title.trim()) { setInvalid(true); return; }
    const submittedTitle = title;
    saveInFlight.current = true;
    saveVersion.current += 1;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const count = await tasks.save({ id: crypto.randomUUID(), title: submittedTitle, createdAt: new Date().toISOString() });
      setTitle(current => current === submittedTitle ? '' : current);
      setInvalid(false);
      setMessage(`Saved on this device. ${count} ${count === 1 ? 'task' : 'tasks'} total.`);
    } catch {
      setError('Could not save on this device. Your title is still here; check available storage and retry.');
    } finally {
      saveInFlight.current = false;
      setSaving(false);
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
