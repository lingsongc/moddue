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

/** A one-page PDF with lines of text, 20 points apart, from 100 points down the page. */
export function textPdf(...lines: string[]): Uint8Array {
  const content = `BT /F1 12 Tf 20 TL 50 742 Td ${lines.map(line => `(${line}) Tj T*`).join(' ')} ET`;
  return new TextEncoder().encode(`%PDF-1.7
1 0 obj
<</Type/Catalog/Pages 2 0 R>>
endobj
2 0 obj
<</Type/Pages/Kids[3 0 R]/Count 1>>
endobj
3 0 obj
<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>>>>>>>
endobj
4 0 obj
<</Length ${content.length}>>
stream
${content}
endstream
endobj
trailer
<</Size 5/Root 1 0 R>>
%%EOF`);
}
