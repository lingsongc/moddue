import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { prepareTimetableImage, type DecodedImage } from '../../src/shared/features/timetable/prepareTimetableImage';

const oneMegabyte = 1024 * 1024;

// A stand-in image whose encoded size grows with its pixel count and quality, so the size search can be checked
// without a browser. `bytesPerPixel` sets how heavy the picture is.
function fakeImage(width: number, height: number, bytesPerPixel: number) {
  const encodes: { width: number; height: number; quality: number }[] = [];
  let closed = 0;
  const image: DecodedImage = {
    width,
    height,
    async encode(w, h, quality) {
      encodes.push({ width: w, height: h, quality });
      return new Blob([new Uint8Array(Math.round(w * h * quality * bytesPerPixel))], { type: 'image/jpeg' });
    },
    close: () => { closed += 1; },
  };
  return { decode: async () => image, encodes, closed: () => closed };
}

test('a large screenshot is shrunk to the size limit and keeps its proportions', async () => {
  const picture = fakeImage(3200, 2000, 0.01);
  const result = await prepareTimetableImage(new Blob(), picture.decode);
  assert.ok(result.ok);
  assert.deepEqual([picture.encodes[0].width, picture.encodes[0].height], [1600, 1000]);
  assert.ok(result.jpeg.size <= oneMegabyte);
});

test('a small image is never enlarged', async () => {
  const picture = fakeImage(800, 600, 0.1);
  const result = await prepareTimetableImage(new Blob(), picture.decode);
  assert.ok(result.ok);
  assert.deepEqual([picture.encodes[0].width, picture.encodes[0].height], [800, 600]);
});

test('quality is lowered before the picture is made smaller', async () => {
  const picture = fakeImage(1600, 1000, 0.8);
  const result = await prepareTimetableImage(new Blob(), picture.decode);
  assert.ok(result.ok);
  assert.ok(result.jpeg.size <= oneMegabyte);
  assert.ok(picture.encodes.length > 1);
  assert.ok(picture.encodes.every(attempt => attempt.width === 1600));
});

test('the picture is made smaller when the lowest quality is still too big', async () => {
  const picture = fakeImage(1600, 1000, 2);
  const result = await prepareTimetableImage(new Blob(), picture.decode);
  assert.ok(result.ok);
  assert.ok(result.jpeg.size <= oneMegabyte);
  assert.ok(picture.encodes.at(-1)!.width < 1600);
});

test('an image that cannot fit is reported as too large instead of being sent', async () => {
  const picture = fakeImage(1600, 1000, 100);
  assert.deepEqual(await prepareTimetableImage(new Blob(), picture.decode), { ok: false, reason: 'too_large' });
});

test('a file that cannot be decoded, or has no size, is reported as unreadable', async () => {
  const broken = async () => { throw new Error('not an image'); };
  assert.deepEqual(await prepareTimetableImage(new Blob(['text']), broken), { ok: false, reason: 'unreadable' });
  const empty = fakeImage(0, 0, 1);
  assert.deepEqual(await prepareTimetableImage(new Blob(), empty.decode), { ok: false, reason: 'unreadable' });
});

test('an image that fails while being encoded is reported as unreadable', async () => {
  const image: DecodedImage = { width: 100, height: 100, encode: async () => { throw new Error('no JPEG'); }, close: () => {} };
  assert.deepEqual(await prepareTimetableImage(new Blob(), async () => image), { ok: false, reason: 'unreadable' });
});

test('the decoded image is always released', async () => {
  for (const bytesPerPixel of [0.01, 100]) {
    const picture = fakeImage(1600, 1000, bytesPerPixel);
    await prepareTimetableImage(new Blob(), picture.decode);
    assert.equal(picture.closed(), 1);
  }
  const empty = fakeImage(0, 0, 1);
  await prepareTimetableImage(new Blob(), empty.decode);
  assert.equal(empty.closed(), 1);
});
