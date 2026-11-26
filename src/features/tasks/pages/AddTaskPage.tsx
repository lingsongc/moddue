import { useState } from 'react';
import { TextField } from '../../../components/Fields/TextField';

export function AddTaskPage() {
  const [title, setTitle] = useState('');

  return <TextField label="Title" placeholder="Task title" value={title} onChange={setTitle} />;
}
