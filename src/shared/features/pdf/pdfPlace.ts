// Where the user was in each PDF, kept while the app is open, and the page a typed page number leads to.

/** view holds the exact spot and zoom in whatever form the pages can go back to. */
export type PdfPlace = { pageIndex: number; view: unknown };

const places = new Map<string, PdfPlace>();

export function keepPdfPlace(fileId: string, place: PdfPlace): void {
  places.set(fileId, place);
}

export const pdfPlace = (fileId: string): PdfPlace | null => places.get(fileId) ?? null;

/** Null when the PDF has no such page. */
export function pageIndexFrom(text: string, pageCount: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const page = Number(text);
  return page >= 1 && page <= pageCount ? page - 1 : null;
}
