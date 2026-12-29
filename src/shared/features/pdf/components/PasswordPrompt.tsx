// Asks for a protected PDF's password each time it opens. The password is only handed to the PDF, never stored.
import { useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { TextField } from '../../../components/Fields/TextField';
import styles from './PdfViewer.module.css';

const messages = { 'wrong-password': 'That password isn’t right. Try again.', failed: 'Couldn’t open this PDF. Try again.' };

export function PasswordPrompt({ unlock }: { unlock(password: string): Promise<'opened' | keyof typeof messages> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const open = async () => {
    if (opening) return;
    if (!password) { setError('Enter the password.'); return; }
    setOpening(true);
    const outcome = await unlock(password);
    // Once opened, the pages have taken this prompt's place.
    if (outcome === 'opened') return;
    setError(messages[outcome]);
    setOpening(false);
  };
  return <form className={styles.password} onSubmit={event => { event.preventDefault(); void open(); }}>
    <p>This PDF is protected with a password.</p>
    <TextField label="Password" type="password" autoComplete="off" autoFocus value={password} isInvalid={error !== null} errorMessage={error ?? undefined}
      validationBehavior="aria" onChange={text => { setPassword(text); setError(null); }} />
    <Button type="submit" isPending={opening}>Open PDF</Button>
  </form>;
}
