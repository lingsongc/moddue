// Adds or edits a link in a note. Where no text is selected to carry a new link, it also asks what text to show.
import { useState } from 'react';
import { Button } from '../../../components/Button/Button';
import { DialogOrSheet, type Presentation } from '../../../components/Dialog/DialogOrSheet';
import { TextField } from '../../../components/Fields/TextField';
import { isAllowedLink } from '../editor/noteExtensions';

type LinkDialogProps = {
  presentation: Presentation;
  /** The address now, empty for a new link. */
  address: string;
  asksForText: boolean;
  /** text is empty when the address itself should show. */
  onSave(address: string, text: string): void;
  onClose(): void;
};

export function LinkDialog({ presentation, address: saved, asksForText, onSave, onClose }: LinkDialogProps) {
  const [address, setAddress] = useState(saved);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const complete = linkAddress(address.trim());
    if (!complete) { setError(address.trim() ? 'Enter a web or email address, such as https://example.com.' : 'Enter a link address.'); return; }
    onSave(complete, text.trim());
    onClose();
  };
  return <DialogOrSheet presentation={presentation} isOpen title={saved ? 'Edit link' : 'Add link'} onOpenChange={open => { if (!open) onClose(); }}
    footer={<>
      <Button variant="plain" onPress={onClose}>Cancel</Button>
      <Button onPress={save}>Save</Button>
    </>}>
    <form onSubmit={event => { event.preventDefault(); save(); }} style={{ display: 'grid', gap: 16 }}>
      <TextField label="Link address" isRequired autoFocus value={address} errorMessage={error ?? undefined} isInvalid={error !== null}
        onChange={value => { setAddress(value); setError(null); }} />
      {asksForText && <TextField label="Text to show" value={text} onChange={setText} />}
      {/* With two fields, Enter saves only when the form has a submit button. */}
      <button type="submit" hidden />
    </form>
  </DialogOrSheet>;
}

/** Completes an address typed without its beginning; null for any that isn't a web or email address. */
export function linkAddress(text: string): string | null {
  const address = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(text) ? text : /^[^\s/@]+@[^\s/@]+$/.test(text) ? `mailto:${text}` : `https://${text}`;
  return isAllowedLink(address) && URL.canParse(address) && !/\s/.test(address) ? address : null;
}
