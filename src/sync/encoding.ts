// Encodings shared by sync storage and Drive snapshots: RFC 8785 canonical JSON and base64 bytes.
import canonicalize from 'canonicalize';

/** JSON in RFC 8785 canonical form, so equal values always produce the same text. */
export function canonicalJson(value: unknown): string {
  const text = canonicalize(value);
  if (text === undefined) throw new Error('Value has no JSON representation');
  return text;
}

export function encodeBytes(bytes: Uint8Array): string {
  return bytes.toBase64();
}

/** Accepts only the exact text encodeBytes produces, so one byte sequence has one encoding. */
export function decodeBytes(value: string): Uint8Array {
  const bytes = Uint8Array.fromBase64(value, { lastChunkHandling: 'strict' });
  if (bytes.toBase64() !== value) throw new Error('Invalid base64 bytes');
  return bytes;
}
