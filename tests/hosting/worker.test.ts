import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleRequest } from '../../worker/handler';
import type { ParsingDeps } from '../../worker/parseTimetable';

const api = 'https://app.moddue.com/api/parse-timetable';
const noParsing = (): ParsingDeps => ({
  runModel: async () => { throw new Error('not used'); },
  usage: { reserve: async () => ({ ok: true }), recordNeurons: async () => {} },
  config: null,
});

test('the Android app may send a cross-origin POST with its device ID after preflight', async () => {
  const response = await handleRequest(new Request(api, {
    method: 'OPTIONS',
    headers: { Origin: 'https://localhost', 'Access-Control-Request-Method': 'POST' },
  }), noParsing);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://localhost');
  assert.match(response.headers.get('Access-Control-Allow-Methods') ?? '', /POST/);
  assert.match(response.headers.get('Access-Control-Allow-Headers') ?? '', /Moddue-Device-Id/);
  assert.match(response.headers.get('Access-Control-Allow-Headers') ?? '', /Moddue-Education-Level/);
  assert.match(response.headers.get('Access-Control-Allow-Headers') ?? '', /Moddue-School/);
});

test('other origins are not allowed to call the API', async () => {
  const response = await handleRequest(new Request(api, {
    method: 'OPTIONS',
    headers: { Origin: 'https://example.com', 'Access-Control-Request-Method': 'POST' },
  }), noParsing);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
});

test('API answers to the Android app carry its CORS header', async () => {
  const response = await handleRequest(new Request(api, { method: 'POST', headers: { Origin: 'https://localhost' } }), noParsing);
  assert.equal(response.status, 500);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://localhost');
});

test('an unknown API route answers 404 with a JSON error', async () => {
  const response = await handleRequest(new Request('https://app.moddue.com/api/unknown', { method: 'POST' }), noParsing);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'not_found' });
});
