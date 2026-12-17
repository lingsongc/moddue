import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { parseFailureMessage, requestTimetableParse, type ParseFailure } from '../../src/shared/features/timetable/requestTimetableParse';

const draft = {
  draftVersion: 1,
  modules: [{ code: 'CS2030S', name: null, slots: [{
    weekday: 'MON', startTime: '10:00', endTime: '12:00', location: null, sessionType: 'Lecture', classNumber: null, weekPattern: { kind: 'all' },
  }] }],
};
const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
const request = { jpeg, level: 'university', school: 'nus', deviceId: '6f1c2a9e-3b4d-4e5f-8a7b-9c0d1e2f3a4b', baseUrl: '' } as const;

const answering = (status: number, body: unknown): typeof fetch => async () => new Response(JSON.stringify(body), { status });

test('the image is sent with the device, level and school, and the draft comes back', async () => {
  let sent: { url: string; init: RequestInit } | null = null;
  const result = await requestTimetableParse({ ...request, baseUrl: 'https://app.moddue.com' }, async (url, init) => {
    sent = { url: String(url), init: init! };
    return Response.json(draft);
  });
  assert.deepEqual(result, { ok: true, draft });
  assert.equal(sent!.url, 'https://app.moddue.com/api/parse-timetable');
  assert.equal(sent!.init.method, 'POST');
  assert.equal(sent!.init.body, jpeg);
  assert.deepEqual(sent!.init.headers, {
    'Content-Type': 'image/jpeg', 'Moddue-Device-Id': request.deviceId, 'Moddue-Education-Level': 'university', 'Moddue-School': 'nus',
  });
});

test('a school level sends no school', async () => {
  let headers: Record<string, string> = {};
  await requestTimetableParse({ ...request, level: 'secondary', school: null }, async (_url, init) => {
    headers = init!.headers as Record<string, string>;
    return Response.json(draft);
  });
  assert.equal(headers['Moddue-Education-Level'], 'secondary');
  assert.ok(!('Moddue-School' in headers));
});

test('each way the service can say no becomes its own failure', async () => {
  const cases: [number, unknown, ParseFailure][] = [
    [429, { error: 'limit_reached', limit: 'device' }, 'device_limit'],
    [429, { error: 'limit_reached', limit: 'network' }, 'network_limit'],
    [429, { error: 'limit_reached', limit: 'service' }, 'service_limit'],
    [429, { error: 'limit_reached' }, 'service_limit'],
    [503, { error: 'parsing_unavailable' }, 'unavailable'],
    [500, { error: 'not_configured' }, 'unavailable'],
    [502, { error: 'unreadable_result' }, 'unreadable_result'],
    [403, { error: 'level_not_offered' }, 'not_offered'],
    [413, { error: 'image_too_large' }, 'unexpected'],
    [400, { error: 'invalid_level' }, 'unexpected'],
  ];
  for (const [status, body, failure] of cases) {
    assert.deepEqual(await requestTimetableParse(request, answering(status, body)), { ok: false, failure }, `${status} ${JSON.stringify(body)}`);
  }
});

test('having no connection is reported as offline', async () => {
  assert.deepEqual(await requestTimetableParse(request, async () => { throw new TypeError('Failed to fetch'); }), { ok: false, failure: 'offline' });
});

test('an answer that is not a valid draft is never passed on', async () => {
  const invalid = [{ draftVersion: 2, modules: [] }, { modules: draft.modules }, 'text', null, { ...draft, modules: [{ ...draft.modules[0], colour: 'red' }] }];
  for (const body of invalid) {
    assert.deepEqual(await requestTimetableParse(request, answering(200, body)), { ok: false, failure: 'unreadable_result' });
  }
  const notJson: typeof fetch = async () => new Response('<html>', { status: 200 });
  assert.deepEqual(await requestTimetableParse(request, notJson), { ok: false, failure: 'unreadable_result' });
});

test('an image with no timetable in it is reported instead of opening an empty review', async () => {
  assert.deepEqual(await requestTimetableParse(request, answering(200, { draftVersion: 1, modules: [] })), { ok: false, failure: 'no_timetable' });
});

test('every failure has a message that points to manual entry', () => {
  const failures: ParseFailure[] = ['offline', 'device_limit', 'network_limit', 'service_limit', 'unavailable', 'unreadable_result', 'no_timetable', 'not_offered', 'unexpected'];
  for (const failure of failures) assert.match(parseFailureMessage(failure), /manually/);
});

test('a module the service listed twice comes back as one', async () => {
  const twice = { ...draft, modules: [draft.modules[0], { ...draft.modules[0], name: 'Programming Methodology II' }] };
  const result = await requestTimetableParse(request, answering(200, twice));
  assert.ok(result.ok);
  assert.equal(result.draft.modules.length, 1);
  assert.equal(result.draft.modules[0].name, 'Programming Methodology II');
  assert.equal(result.draft.modules[0].slots.length, 1);
});
