// Change notifications after a commit, delivered to listeners on this page and to other tabs.
type ChangeListener = (topic: string) => void;
type ChangeMessage = { databaseName: string; topic: string };

interface ChangeChannel {
  listeners: Set<ChangeListener>;
  channel?: BroadcastChannel;
}

const channels = new Map<string, ChangeChannel>();

export function subscribeToChanges(databaseName: string, listener: ChangeListener): () => void {
  const entry = getChannel(databaseName);
  entry.listeners.add(listener);
  // Repeated calls are no-ops so one subscription cannot close a channel twice.
  let subscribed = true;
  return () => {
    if (!subscribed) return;
    subscribed = false;
    entry.listeners.delete(listener);
    if (entry.listeners.size > 0) return;
    // A stale entry was already closed and removed by the call that emptied it,
    // so only the current map entry is cleaned up; a newer entry stays intact.
    if (channels.get(databaseName) !== entry) return;
    entry.channel?.close();
    channels.delete(databaseName);
  };
}

export function notifyChange(databaseName: string, topic: string): void {
  const entry = channels.get(databaseName);
  const message: ChangeMessage = { databaseName, topic };
  for (const listener of entry?.listeners ?? []) {
    try { listener(topic); } catch { /* A refresh listener cannot undo a committed write. */ }
  }
  // Without a subscriber here, a short-lived channel still reaches other tabs.
  const channel = entry ? entry.channel : openChannel(databaseName);
  try { channel?.postMessage(message); } catch { /* Notifications are best-effort signals to reread. */ }
  if (!entry) channel?.close();
}

function getChannel(databaseName: string): ChangeChannel {
  const existing = channels.get(databaseName);
  if (existing) return existing;

  const entry: ChangeChannel = { listeners: new Set(), channel: openChannel(databaseName) };
  if (entry.channel) {
    entry.channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (!isChangeMessage(data) || data.databaseName !== databaseName) return;
      for (const listener of entry.listeners) {
        try { listener(data.topic); } catch { /* One tab listener cannot block another. */ }
      }
    };
  }
  channels.set(databaseName, entry);
  return entry;
}

function openChannel(databaseName: string): BroadcastChannel | undefined {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return undefined;
  try {
    return new BroadcastChannel(`moddue:${databaseName}:changes`);
  } catch {
    return undefined; // The local subscription still works without BroadcastChannel.
  }
}

function isChangeMessage(value: unknown): value is ChangeMessage {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as Record<string, unknown>;
  return typeof message.databaseName === 'string' && typeof message.topic === 'string';
}
