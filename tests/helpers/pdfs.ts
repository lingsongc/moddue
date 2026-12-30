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

/** A one-page PDF with annotations written as PDF objects, numbered from 4; packed stores them compactly, as newer PDFs do. */
export function pdfWith(annotations: readonly string[], { packed = false } = {}): Uint8Array {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Annots[${annotations.map((_, index) => `${index + 4} 0 R`).join(' ')}]>>`, ...annotations];
  const count = objects.length, start = '%PDF-1.7\n';
  if (!packed) {
    let text = start;
    const offsets = objects.map((object, index) => {
      const offset = text.length;
      text += `${index + 1} 0 obj\n${object}\nendobj\n`;
      return String(offset).padStart(10, '0');
    });
    return new TextEncoder().encode(`${text}xref\n0 ${count + 1}\n0000000000 65535 f \n${offsets.map(offset => `${offset} 00000 n \n`).join('')}trailer\n<</Size ${count + 1}/Root 1 0 R>>\nstartxref\n${text.length}\n%%EOF`);
  }
  let offset = 0;
  const places = objects.map((object, index) => {
    const place = `${index + 1} ${offset}`;
    offset += object.length + 1;
    return place;
  });
  const head = `${places.join(' ')} `, body = `${head}${objects.join(' ')} `;
  const stored = `${count + 1} 0 obj\n<</Type/ObjStm/N ${count}/First ${head.length}/Length ${body.length}>>stream\n${body}\nendstream\nendobj\n`;
  const table = start.length + stored.length;
  const rows = [[0, 0, 255], ...objects.map((_, index) => [2, count + 1, index]), [1, start.length, 0], [1, table, 0]];
  const hex = rows.map(([type, a, b]) => `0${type}${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(4, '0')}`).join('');
  return new TextEncoder().encode(`${start}${stored}${count + 2} 0 obj\n<</Type/XRef/Size ${count + 3}/W[1 4 2]/Root 1 0 R/Filter/ASCIIHexDecode/Length ${hex.length + 1}>>stream\n${hex}>\nendstream\nendobj\nstartxref\n${table}\n%%EOF`);
}
