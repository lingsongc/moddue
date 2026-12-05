// Encodings shared by sync storage and Drive snapshots: stable JSON and base64 bytes.

/** JSON with object keys sorted, so equal values always produce the same text. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function encodeBytes(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Accepts only the exact text encodeBytes produces, so one byte sequence has one encoding. */
export function decodeBytes(value: string): Uint8Array {
  const bytes = Uint8Array.from(atob(value), character => character.charCodeAt(0));
  if (encodeBytes(bytes) !== value) throw new Error('Invalid base64 bytes');
  return bytes;
}
