// Small PDFs made in memory for tests that open them with the real library.

/** A PDF with empty pages, each turned as given. */
export function emptyPdf(...rotations: number[]): Uint8Array {
  const kids = rotations.map((_, index) => `${index + 3} 0 R`).join(' ');
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${kids}]/Count ${rotations.length}>>`,
    ...rotations.map(rotation => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Rotate ${rotation}>>`)];
  let text = '%PDF-1.7\n';
  const offsets = objects.map((object, index) => {
    const offset = text.length;
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const start = text.length, size = objects.length + 1;
  text += `xref\n0 ${size}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${size}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`;
  return new TextEncoder().encode(text);
}
