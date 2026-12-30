import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canFollowLink } from '../../src/shared/features/pdf/pdfLinks';

test('web and email links and links to a page of the same PDF can be followed', () => {
  for (const uri of ['http://example.com', 'https://example.com/a?b#c', 'HTTPS://EXAMPLE.COM', 'mailto:ada@example.com', 'www.example.com', '//example.com/a', ' https://example.com ']) {
    assert.equal(canFollowLink({ kind: 'uri', uri }), true, uri);
  }
  assert.equal(canFollowLink({ kind: 'goto' }), true);
});

test('every other address is refused, including relative ones that would open a page of Moddue', () => {
  for (const uri of ['tel:+6512345678', 'javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,hi', 'file:///C:/a.txt', 'intent://a#Intent;end', 'blob:https://example.com/1', '/account', 'page2.html', 'https://', '']) {
    assert.equal(canFollowLink({ kind: 'uri', uri }), false, uri);
  }
});

test('links that run a script, start a program or open another file are refused', () => {
  for (const kind of ['javascript', 'launch', 'goto-remote', 'named', 'unknown']) assert.equal(canFollowLink({ kind }), false, kind);
});
