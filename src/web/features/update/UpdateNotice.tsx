// The notice at the top of the page once a new version has downloaded, offering to reload into it. Until then the open
// tabs keep the version they started with.
import { useSyncExternalStore } from 'react';
import { Button } from '../../../shared/components/Button/Button';
import { InlineNotice } from '../../../shared/components/InlineNotice/InlineNotice';
import { appUpdate } from './appUpdate';

export function UpdateNotice({ className }: { className?: string }) {
  const ready = useSyncExternalStore(appUpdate.subscribe, appUpdate.isReady);
  if (!ready) return null;
  return <div className={className}>
    <InlineNotice tone="info" announcement="polite" actionPlacement="end"
      action={<Button variant="plain" aria-label="Reload to update" onPress={() => void appUpdate.apply()}>Reload</Button>}>
      A new version is ready.
    </InlineNotice>
  </div>;
}
