import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../../worker/index';

const api = 'https://app.moddue.com/api/parse-timetable';

test('the Android app may send a cross-origin POST to the API after preflight', async () => {
  const response = await worker.fetch(new Request(api, {
    method: 'OPTIONS',
    headers: { Origin: 'https://localhost', 'Access-Control-Request-Method': 'POST' },
  }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://localhost');
  assert.match(response.headers.get('Access-Control-Allow-Methods') ?? '', /POST/);
});

test('other origins are not allowed to call the API', async () => {
  const response = await worker.fetch(new Request(api, {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'POST' },
  }));
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
});

test('an unknown API route answers 404 with a JSON error', async () => {
  const response = await worker.fetch(new Request(api, { method: 'POST', headers: { Origin: 'https://localhost' } }));
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'not_found' });
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://localhost');
});
