import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepPdfPlace, pageIndexFrom, pdfPlace } from '../../src/shared/features/pdf/pdfPlace';

test('each PDF goes back to its own place', () => {
  keepPdfPlace('a', { pageIndex: 4, view: 'top of page 5' });
  keepPdfPlace('b', { pageIndex: 1, view: 'half of page 2' });
  keepPdfPlace('a', { pageIndex: 6, view: 'top of page 7' });
  assert.deepEqual(pdfPlace('a'), { pageIndex: 6, view: 'top of page 7' });
  assert.deepEqual(pdfPlace('b'), { pageIndex: 1, view: 'half of page 2' });
  assert.equal(pdfPlace('never opened'), null);
});

test('a typed page number leads to that page', () => {
  assert.equal(pageIndexFrom('1', 42), 0);
  assert.equal(pageIndexFrom(' 42 ', 42), 41);
});

test('a page the PDF doesn’t have, or text that isn’t a number, leads nowhere', () => {
  for (const text of ['0', '43', '-1', '1.5', 'two', '', '1e1']) assert.equal(pageIndexFrom(text, 42), null, text);
});
