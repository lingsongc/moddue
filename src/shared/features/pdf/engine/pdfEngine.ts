// The PDF library's engine, which reads and draws PDFs in a worker. It starts with the first PDF opened and is shared by
// the ones after it, because starting takes a moment.
import { Capacitor } from '@capacitor/core';
import { localEngine } from '@embedpdf/engine';
import type { FileContents } from '../../files/data-access/attachmentRepository';

export type PdfSource = Extract<FileContents, { status: 'ok' }>['source'];

let engine: ReturnType<typeof localEngine> | null = null;

export const pdfEngine = () => engine ??= localEngine();

/** Read again for each opening, because the engine takes the bytes over. */
export async function readPdfBytes(source: PdfSource, signal?: AbortSignal): Promise<Uint8Array> {
  if (source.kind === 'blob') return new Uint8Array(await source.blob.arrayBuffer());
  const response = await fetch(Capacitor.convertFileSrc(source.uri), { signal });
  if (!response.ok) throw new Error('The PDF couldn’t be read from this device.');
  return new Uint8Array(await response.arrayBuffer());
}
