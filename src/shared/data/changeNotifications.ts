// Change notifications after a commit, delivered to listeners on this page and to other tabs.
import * as v from 'valibot';

type ChangeListener = (topic: string) => void;
type ChangeMessage = v.InferOutput<typeof changeMessageSchema>;

interface ListenerHub {
  listeners: Set<ChangeListener>;
  channel?: BroadcastChannel;
}

const changeMessageSchema = v.object({ databaseName: v.string(), topic: v.string() });
// Keyed by database name. The running app only has the main moddue database; tests use other names.
const hubs = new Map<string, ListenerHub>();

export function subscribeToChanges(databaseName: string, listener: ChangeListener): () => void {
  const hub = getHub(databaseName);
  hub.listeners.add(listener);
  // Repeated calls are no-ops so one subscription cannot close a channel twice.
  let subscribed = true;
  return () => {
    if (!subscribed) return;
    subscribed = false;
    hub.listeners.delete(listener);
    if (hub.listeners.size > 0) return;
    // A stale hub was already closed and removed by the call that emptied it,
    // so only the hub still in the map is cleaned up; a newer hub stays intact.
    if (hubs.get(databaseName) !== hub) return;
    hub.channel?.close();
    hubs.delete(databaseName);
  };
}

export function notifyChange(databaseName: string, topic: string): void {
  const hub = hubs.get(databaseName);
  const message: ChangeMessage = { databaseName, topic };
  for (const listener of hub?.listeners ?? []) {
    try { listener(topic); } catch { /* A refresh listener cannot undo a committed write. */ }
  }
  // Without a subscriber here, a short-lived channel still reaches other tabs.
  const channel = hub ? hub.channel : openChannel(databaseName);
  try { channel?.postMessage(message); } catch { /* Notifications are best-effort signals to reread. */ }
  if (!hub) channel?.close();
}

function getHub(databaseName: string): ListenerHub {
  const existing = hubs.get(databaseName);
  if (existing) return existing;

  const hub: ListenerHub = { listeners: new Set(), channel: openChannel(databaseName) };
  if (hub.channel) {
    hub.channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (!v.is(changeMessageSchema, data) || data.databaseName !== databaseName) return;
      for (const listener of hub.listeners) {
        try { listener(data.topic); } catch { /* One tab listener cannot block another. */ }
      }
    };
  }
  hubs.set(databaseName, hub);
  return hub;
}

function openChannel(databaseName: string): BroadcastChannel | undefined {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return undefined;
  try {
    return new BroadcastChannel(`moddue:${databaseName}:changes`);
  } catch {
    return undefined; // The local subscription still works without BroadcastChannel.
  }
}
