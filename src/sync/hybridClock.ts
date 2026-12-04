export type HybridClock = { readonly time: string; readonly counter: number; readonly deviceId: string };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseHybridClock(raw: unknown): HybridClock | null {
  if (typeof raw !== 'string') return null;
  const parts = raw.split('/');
  if (parts.length !== 3 || !validTime(parts[0]) || !/^(0|[1-9]\d*)$/.test(parts[1])
    || !Number.isSafeInteger(Number(parts[1])) || !uuidPattern.test(parts[2])) return null;
  return { time: parts[0], counter: Number(parts[1]), deviceId: parts[2] };
}

export function compareHybridClocks(left: string, right: string): -1 | 0 | 1 {
  const a = requiredClock(left), b = requiredClock(right);
  return order(a.time, b.time) || order(a.counter, b.counter) || order(a.deviceId, b.deviceId);
}

export function nextLocalClock(last: string | null, wallTime: string, deviceId: string): string {
  const local = validateLocal(last, wallTime, deviceId);
  return local && local.time >= wallTime
    ? encode(local.time, local.counter + 1, deviceId) : encode(wallTime, 0, deviceId);
}

export function observeRemoteClock(last: string | null, remote: string, wallTime: string, deviceId: string): string {
  const local = validateLocal(last, wallTime, deviceId), incoming = requiredClock(remote);
  const time = [wallTime, incoming.time, ...(local ? [local.time] : [])].sort().at(-1)!;
  const counter = time === local?.time && time === incoming.time ? Math.max(local.counter, incoming.counter) + 1
    : time === local?.time ? local.counter + 1 : time === incoming.time ? incoming.counter + 1 : 0;
  return encode(time, counter, deviceId);
}

function validateLocal(last: string | null, wallTime: string, deviceId: string): HybridClock | null {
  if (!validTime(wallTime)) throw new Error('invalid-wall-time');
  const local = last === null ? null : requiredClock(last);
  if (!uuidPattern.test(deviceId) || (local && local.deviceId !== deviceId)) throw new Error('device-mismatch');
  return local;
}

function requiredClock(raw: string): HybridClock {
  const clock = parseHybridClock(raw);
  if (!clock) throw new Error('invalid-clock');
  return clock;
}

function encode(time: string, counter: number, deviceId: string): string {
  if (!Number.isSafeInteger(counter)) throw new Error('clock-exhausted');
  return `${time}/${counter}/${deviceId}`;
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

function order<T extends number | string>(a: T, b: T): -1 | 0 | 1 { return a < b ? -1 : a > b ? 1 : 0; }
