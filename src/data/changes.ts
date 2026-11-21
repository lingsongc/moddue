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
  const entry = getChannel(databaseName);
  const message: ChangeMessage = { databaseName, topic };
  for (const listener of entry.listeners) {
    try { listener(topic); } catch { /* A refresh listener cannot undo a committed write. */ }
  }
  try { entry.channel?.postMessage(message); } catch { /* Notifications are best-effort signals to reread. */ }
}

function getChannel(databaseName: string): ChangeChannel {
  const existing = channels.get(databaseName);
  if (existing) return existing;

  const entry: ChangeChannel = { listeners: new Set() };
  if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(`moddue:${databaseName}:changes`);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        const data = event.data;
        if (!isChangeMessage(data) || data.databaseName !== databaseName) return;
        for (const listener of entry.listeners) {
          try { listener(data.topic); } catch { /* One tab listener cannot block another. */ }
        }
      };
      entry.channel = channel;
    } catch { /* The local subscription still works without BroadcastChannel. */ }
  }
  channels.set(databaseName, entry);
  return entry;
}

function isChangeMessage(value: unknown): value is ChangeMessage {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as Record<string, unknown>;
  return typeof message.databaseName === 'string' && typeof message.topic === 'string';
}
