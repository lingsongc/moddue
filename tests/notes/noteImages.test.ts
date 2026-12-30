import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AttachmentRecord } from '../../src/shared/features/files/domain/attachment';
import { setupNotes } from '../helpers/notesSetup';

type Base = Awaited<ReturnType<typeof setupNotes>>;
const bytes = new Map<string, Blob>();
const world = { files: null as Base['files'] | null, connection: 'wifi', downloads: 0, download: null as ((file: AttachmentRecord) => Promise<{ status: string }>) | null };
Object.assign(globalThis, { imageWorld: world, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } });
const hook = registerHooks({ load(url, context, nextLoad) {
  const mock = (source: string) => ({ format: 'module' as const, shortCircuit: true, source });
  if (url.endsWith('.css')) return mock('export default {}');
  if (url.includes('@capacitor/core')) return mock('export const Capacitor = { isNativePlatform: () => true, convertFileSrc: path => path };');
  if (url.includes('@capacitor/network')) return mock('export const Network = { getStatus: async () => ({ connected: globalThis.imageWorld.connection !== "none", connectionType: globalThis.imageWorld.connection }) };');
  if (url.includes('@capacitor-community/file-opener')) return mock('export const FileOpener = {};');
  if (url.endsWith('/downloadStore.ts')) return mock('export const fileDownloads = { download: file => { globalThis.imageWorld.downloads++; return globalThis.imageWorld.download(file); } };');
  if (url.endsWith('/attachmentStore.ts')) return mock('export const attachmentRepository = { contents: id => globalThis.imageWorld.files.contents(id) };');
  if (/\/localQueries\.tsx?$/.test(url)) return mock('export function useLocalQuery() { return { query: { status: "loading" }, retry() {} }; }');
  return nextLoad(url, context);
} });
const { createNoteImages, pastedFiles } = await import('../../src/shared/features/notes/editor/noteImages');
const { ImageContent, WebImage } = await import('../../src/shared/features/notes/editor/NoteImageView');
const { ensureContents, imageAddress } = await import('../../src/shared/features/files/openFile');
hook.deregister();

const png = (text = 'png bytes') => new File([text], 'image.png', { type: 'image/png' });
beforeEach(() => { world.connection = 'wifi'; world.downloads = 0; });

async function setup() {
  const base = await setupNotes();
  world.files = base.files;
  world.download = async file => {
    await base.contents.write(file.contentRef, bytes.get(file.contentRef)!);
    await base.db.execute('INSERT INTO attachment_contents (content_ref, byte_size, sha256, last_opened_at) VALUES (?, ?, ?, 1)', [file.contentRef, file.byteSize, file.sha256]);
    return { status: 'done' };
  };
  const images = createNoteImages({ files: base.files, ensure: ensureContents, address: imageAddress });
  /** Leaves the file listed but takes its contents off this device, as for an image added on another one. */
  const takeAway = async (id: string) => {
    const [{ attachment }] = (await base.files.listByIds([id])).files;
    bytes.set(attachment.contentRef, (await base.contents.read(attachment.contentRef))!);
    await base.contents.remove(attachment.contentRef);
    await base.db.execute('DELETE FROM attachment_contents WHERE content_ref = ?', [attachment.contentRef]);
  };
  return { ...base, images, takeAway };
}

test('a pasted image is saved as an embedded file, which no file list shows, before its ID is given', async () => {
  const { images, files, folders } = await setup();
  await folders.create({ id: 'week', moduleId: 'm', parentFolderId: null, name: 'Week 3' });
  const { ids, refused } = await images.add([png(), new Blob(['no name'], { type: 'image/webp' })], { moduleId: 'm', folderId: 'week' });
  assert.equal(refused, null);
  const saved = (await files.listByIds(ids)).files.map(file => file.attachment);
  assert.deepEqual(saved.map(({ embedded, moduleId, folderId }) => [embedded, moduleId, folderId]), [[true, 'm', 'week'], [true, 'm', 'week']]);
  assert.ok(saved.every(({ filename }) => filename));
  assert.deepEqual((await files.list()).files, []);
});

test('a refused image adds nothing and says why', async () => {
  const { images, pdf } = await setup();
  const add = (file: Blob, moduleId: string | null = 'm') => images.add([file], { moduleId });
  assert.deepEqual(await add(pdf()), { ids: [], refused: 'Notes can hold PNG, JPEG and WebP images.' });
  assert.deepEqual(await add(new Blob(['<svg/>'], { type: 'image/svg+xml' })), { ids: [], refused: 'Notes can hold PNG, JPEG and WebP images.' });
  assert.deepEqual(await add(png('')), { ids: [], refused: 'This file is empty.' });
  assert.match((await add(png(), 'nowhere')).refused!, /folder was deleted/);
  const mixed = await images.add([pdf(), png()], { moduleId: 'm' });
  assert.equal(mixed.ids.length, 1);
  assert.ok(mixed.refused);
});

test('an image from another device downloads and then shows', async () => {
  const { images, takeAway } = await setup();
  const { ids: [id] } = await images.add([png()], { moduleId: 'm' });
  await takeAway(id);
  assert.equal((await images.open(id)).status, 'ready');
  assert.equal(world.downloads, 1);
  assert.equal((await images.open(id)).status, 'ready');
  assert.equal(world.downloads, 1);
});

test('on mobile data it asks first, and offline it says so', async () => {
  const { images, takeAway } = await setup();
  const { ids: [id] } = await images.add([png('123456')], { moduleId: 'm' });
  await takeAway(id);
  world.connection = 'cellular';
  assert.deepEqual(await images.open(id), { status: 'ask', size: 6 });
  assert.equal(world.downloads, 0);
  world.connection = 'none';
  assert.deepEqual(await images.open(id, { confirmed: true }), { status: 'unavailable', reason: 'offline' });
  world.connection = 'cellular';
  assert.equal((await images.open(id, { confirmed: true })).status, 'ready');
});

test('an image whose file isn’t here yet, or is a PDF, isn’t shown', async () => {
  const { images, files, pdf } = await setup();
  assert.deepEqual(await images.open('unknown'), { status: 'unavailable', reason: 'missing' });
  await files.add({ id: 'f', moduleId: 'm', filename: 'f.pdf', contents: pdf() });
  assert.deepEqual(await images.open('f'), { status: 'unavailable', reason: 'missing' });
});

test('an image still shows after its note moves and its old module is deleted', async () => {
  const { images, notes, text, academic, module } = await setup();
  const { noteUpdate, element } = await import('../helpers/noteDocs');
  await notes.create({ id: 'n', moduleId: 'm', folderId: null, title: 'Note' });
  const { ids: [id] } = await images.add([png()], { moduleId: 'm' });
  await text.append('n', noteUpdate(element('image', [], { src: `attachment:${id}` })), 1);
  await notes.move('n', { moduleId: 'other', folderId: null });
  await academic.deleteModule(module);
  assert.equal((await images.open(id)).status, 'ready');
});

test('a web image is never fetched', () => {
  const web = renderToStaticMarkup(createElement(WebImage, { source: 'https://example.com/pixel.png', description: 'Chart' }));
  assert.match(web, /<a[^>]*href="https:\/\/example\.com\/pixel\.png"/);
  assert.doesNotMatch(web, /<img|src=/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(WebImage, { source: 'javascript:alert(1)', description: '' })), /javascript|<img/);
});

test('an image that can’t be shown gives its description and what to do', () => {
  const show = (image: Parameters<typeof ImageContent>[0]['image']) => renderToStaticMarkup(createElement(ImageContent,
    { image, description: 'A red-black tree', onDownload() {}, onRetry() {} }));
  assert.match(show({ status: 'unavailable', reason: 'missing' }), /Image isn’t on this device.*A red-black tree.*Try again/);
  assert.match(show({ status: 'ask', size: 1258291 }), /<button[^>]*>.*Download image \(1\.2 MB\)/);
  assert.match(show({ status: 'ready', url: 'blob:x', release() {} }), /<img[^>]*alt="A red-black tree"/);
});

test('a copied picture is taken, but text copied with a picture of itself is pasted as text', () => {
  const files = [png()];
  assert.equal(pastedFiles({ files, html: '' }), files);
  assert.equal(pastedFiles({ files, html: '<meta charset="utf-8"><!--StartFragment--><img src="https://example.com/a.png" alt="x"><!--EndFragment-->' }), files);
  assert.equal(pastedFiles({ files, html: '<style>td { color: red }</style><table><tr><td>12</td></tr></table>' }), null);
  assert.equal(pastedFiles({ files, html: '<p>Lecture 3</p>' }), null);
  assert.equal(pastedFiles({ files: [], html: '' }), null);
});
