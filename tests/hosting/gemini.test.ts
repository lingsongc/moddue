import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geminiModel } from '../../worker/gemini';

test('the request goes to the model\'s generateContent with the key in a header, never in the address', async () => {
  let sent: { url: string; init: RequestInit } | null = null;
  const run = geminiModel('secret-key', async (url, init) => {
    sent = { url: String(url), init: init! };
    return Response.json({ candidates: [] });
  });
  const answer = await run('gemini-3.5-flash', { contents: [] });
  assert.deepEqual(answer, { status: 200, body: { candidates: [] } });
  assert.equal(sent!.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent');
  assert.ok(!sent!.url.includes('secret-key'));
  assert.equal((sent!.init.headers as Record<string, string>)['x-goog-api-key'], 'secret-key');
  assert.deepEqual(JSON.parse(String(sent!.init.body)), { contents: [] });
});

test('an error status comes back as it is, and a body that is not JSON comes back empty', async () => {
  const run = geminiModel('key', async () => new Response('<html>quota</html>', { status: 429 }));
  assert.deepEqual(await run('gemini-3.5-flash', {}), { status: 429, body: null });
});
