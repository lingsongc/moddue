import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createManagedDatabase } from '../../src/shared/data/sqlite/managedDatabase';
import { availableOfflineFiles } from '../../src/shared/features/files/transfers/contentCache';
import { createItemMover } from '../../src/shared/features/notes/moveItems';
import { createAnnotationRepository } from '../../src/shared/features/pdf/data-access/annotationRepository';
import { preparePicture, type PictureCodec } from '../../src/shared/features/pdf/preparePicture';
import { RecordDeletedError } from '../../src/shared/sync/liveRecords';
import { samples } from '../helpers/annotations';
import { setupNotes } from '../helpers/notesSetup';

const png = (text = 'picture') => new Blob([text], { type: 'image/png' });
const jpeg = (...parts: BlobPart[]) => new Blob([new Uint8Array([0xff, 0xd8, 0xff]), ...parts], { type: 'image/jpeg' });

async function setup() {
  const base = await setupNotes();
  const { db, name, scope, files, folders, pdf, store } = base;
  await folders.create({ id: 'week', moduleId: 'm', parentFolderId: null, name: 'Week 3' });
  await files.add({ id: 'f', moduleId: 'm', folderId: 'week', filename: 'f.pdf', contents: pdf() });
  const annotations = createAnnotationRepository(name, { openDatabase: async () => db });
  const mover = createItemMover(createManagedDatabase(async () => db), name);
  const image = async (id = 'image') => (await store.read('attachment', id))?.view.record;
  const offline = async () => (await availableOfflineFiles(db, scope)).map(file => file.id).sort();
  return { ...base, annotations, mover, image, offline };
}

test('a picture is stored where its PDF is, and no file list shows it', async () => {
  const { files, annotations, image, scope } = await setup();
  await files.addPicture(samples.picture, png());
  assert.deepEqual(await annotations.list('f'), [{ ...samples.picture, appDataId: scope.appDataId }]);
  const { moduleId, folderId, embedded, mimeType } = (await image())!;
  assert.deepEqual({ moduleId, folderId, embedded, mimeType }, { moduleId: 'm', folderId: 'week', embedded: true, mimeType: 'image/png' });
  assert.equal((await files.contents('image')).status, 'ok');
  assert.deepEqual((await files.list()).files.map(({ attachment, annotated }) => [attachment.id, annotated]), [['f', true]]);
});

test('an open PDF hears that a picture was added', async t => {
  const { files, annotations } = await setup();
  let heard = 0;
  t.after(annotations.subscribe('f', () => { heard += 1; }));
  await files.addPicture(samples.picture, png());
  assert.ok(heard > 0);
});

test('a picture that can’t be saved leaves nothing behind', async () => {
  const { files, annotations, image, contents } = await setup();
  const stored = (await contents.list()).length;
  await assert.rejects(files.addPicture({ ...samples.picture, geometry: null }, png()));
  await files.remove('f');
  await assert.rejects(files.addPicture(samples.picture, png()), RecordDeletedError);
  assert.equal(await image(), undefined);
  assert.equal((await contents.list()).length, stored);
  await files.restore('f');
  assert.deepEqual(await annotations.list('f'), []);
});

test('adding a picture again after the first answer was lost changes nothing', async () => {
  const { files, annotations, contents } = await setup();
  await files.addPicture(samples.picture, png());
  const stored = (await contents.list()).length;
  await files.addPicture(samples.picture, png());
  assert.equal((await contents.list()).length, stored);
  assert.equal((await annotations.list('f')).length, 1);
});

test('deleting a picture keeps its image, so it can come back', async () => {
  const { files, annotations } = await setup();
  await files.addPicture(samples.picture, png());
  await annotations.save('f', [{ kind: 'delete', id: 'picture' }], 'delete');
  assert.equal((await files.contents('image')).status, 'ok');
  await annotations.save('f', [{ kind: 'restore', id: 'picture' }], 'restore');
  assert.deepEqual((await annotations.list('f')).map(({ imageId }) => imageId), ['image']);
});

test('a PDF added with pictures already on it is stored with them, or not at all', async () => {
  const { files, annotations, image, contents, pdf } = await setup();
  const picture = { ...samples.picture, attachmentId: 'g' }, stored = (await contents.list()).length;
  const add = (record: typeof picture) => files.add({ id: 'g', moduleId: 'm', folderId: 'week', filename: 'g.pdf', contents: pdf(), annotations: [record], pictures: [{ id: 'image', contents: png() }] });
  await assert.rejects(add({ ...picture, geometry: null }));
  assert.equal((await contents.list()).length, stored);
  await add(picture);
  const { moduleId, folderId, embedded } = (await image())!;
  assert.deepEqual({ moduleId, folderId, embedded }, { moduleId: 'm', folderId: 'week', embedded: true });
  assert.equal((await files.contents('image')).status, 'ok');
  assert.equal((await annotations.list('g')).length, 1);
});

test('annotations are listed in the order they were made', async () => {
  const { files, annotations } = await setup();
  const made = [['z', 1], ['a', 2], ['m', 3]] as const;
  await annotations.save('f', made.map(([id, day]) => ({ kind: 'create' as const, record: { ...samples.comment, id, createdAt: `2026-12-0${day}T00:00:00Z` } })), 'made');
  await files.addPicture({ ...samples.picture, createdAt: '2026-12-02T12:00:00Z' }, png());
  assert.deepEqual((await annotations.list('f')).map(({ id }) => id), ['z', 'a', 'picture', 'm']);
});

test('moving a PDF takes its pictures along, and undo brings them back', async () => {
  const { files, mover, image } = await setup();
  await files.addPicture(samples.picture, png());
  const { undo } = await mover.move([{ type: 'attachment', id: 'f' }], { moduleId: 'other' });
  assert.deepEqual([(await image())!.moduleId, (await image())!.folderId], ['other', null]);
  await undo();
  assert.deepEqual([(await image())!.moduleId, (await image())!.folderId], ['m', 'week']);
});

test('restoring a PDF out of a deleted folder takes its pictures along', async () => {
  const { files, folders, image } = await setup();
  await files.addPicture(samples.picture, png());
  await folders.remove('week');
  await files.restore('f');
  assert.deepEqual([(await image())!.moduleId, (await image())!.folderId], ['m', null]);
});

test('a copied PDF has pictures of its own', async () => {
  const { files, mover, store, image } = await setup();
  await files.addPicture(samples.picture, png());
  await mover.copy([{ type: 'attachment', id: 'f' }], { moduleId: 'other' });
  const copy = (await files.list()).files.find(file => file.attachment.id !== 'f')!.attachment;
  const [{ record: { imageId } }] = await store.list('annotation', copy.id);
  assert.notEqual(imageId, 'image');
  await files.remove('image');
  assert.equal((await image(imageId!))!.moduleId, 'other');
  assert.equal((await files.contents(imageId!)).status, 'ok');
});

test('a PDF kept available offline keeps its pictures too, but not deleted ones', async () => {
  const { files, annotations, offline } = await setup();
  await files.addPicture(samples.picture, png());
  await files.setAvailableOffline({ kind: 'file', id: 'f' }, true);
  assert.deepEqual(await offline(), ['f', 'image']);
  await annotations.save('f', [{ kind: 'delete', id: 'picture' }], 'delete');
  assert.deepEqual(await offline(), ['f']);
});

/** Decodes to the given size and says what was drawn, instead of drawing. */
function codec(width: number, height: number) {
  const drawn: { width: number; height: number; type: string }[] = [];
  const decoded: PictureCodec = async () => ({ width, height, close: () => {},
    draw: async (size, type) => { drawn.push({ ...size, type }); return new Blob(['drawn'], { type }); } });
  return { decoded, drawn };
}

test('a screenshot is kept exactly as it is', async () => {
  const { decoded, drawn } = codec(1300, 850), file = png();
  assert.deepEqual(await preparePicture(file, decoded), { outcome: 'ok', contents: file, width: 1300, height: 850 });
  assert.deepEqual(drawn, []);
});

test('a very large picture is shrunk in proportion and keeps its format', async () => {
  const wide = codec(5000, 2000), tall = codec(1000, 4000);
  const result = await preparePicture(png(), wide.decoded);
  assert.deepEqual(result.outcome === 'ok' && [result.width, result.height, result.contents.type], [2500, 1000, 'image/png']);
  await preparePicture(jpeg(), tall.decoded);
  assert.deepEqual(tall.drawn, [{ width: 625, height: 2500, type: 'image/jpeg' }]);
});

test('a WebP becomes a PNG, which PDFs can hold', async () => {
  const { decoded, drawn } = codec(300, 200);
  const result = await preparePicture(new Blob(['w'], { type: 'image/webp' }), decoded);
  assert.equal(result.outcome === 'ok' && result.contents.type, 'image/png');
  assert.deepEqual(drawn, [{ width: 300, height: 200, type: 'image/png' }]);
});

test('a camera photo is drawn again, so it is upright and loses where it was taken', async () => {
  const { decoded, drawn } = codec(400, 300);
  await preparePicture(jpeg('..Exif\0\0..'), decoded);
  assert.deepEqual(drawn, [{ width: 400, height: 300, type: 'image/jpeg' }]);
  const plain = jpeg('no camera details');
  assert.deepEqual(await preparePicture(plain, decoded), { outcome: 'ok', contents: plain, width: 400, height: 300 });
});

test('a file that isn’t a picture, or can’t be read, is refused with the reason', async () => {
  const { decoded } = codec(10, 10);
  const refused = async (...args: Parameters<typeof preparePicture>) => {
    const result = await preparePicture(...args);
    assert.ok(result.outcome === 'refused' && result.reason);
  };
  await refused(new Blob(['x'], { type: 'text/plain' }), decoded);
  await refused(new Blob([], { type: 'image/png' }), decoded);
  await refused(png(), async () => { throw new Error('not an image'); });
});
