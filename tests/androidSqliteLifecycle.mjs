import assert from 'node:assert/strict';
import canonicalize from 'canonicalize';
import { createHash, randomUUID } from 'node:crypto';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

const execFile = promisify(execFileCallback);
const packageId = 'com.moddue.app';
const databaseName = 'moddue';
const ordinaryTimeoutMs = 15_000;
const bootTimeoutMs = 150_000;

const options = parseArguments(process.argv.slice(2));
const adbPath = findAdbPath();
const activeSessions = new Set();
const activeForwards = new Set();
let originalNetwork;

function parseArguments(args) {
  const parsed = { serial: 'emulator-5554' };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--serial' && args[index + 1]) parsed.serial = args[++index];
    else if (argument === '--help' || argument === '-h') {
      process.stdout.write('Usage: node tests/androidSqliteLifecycle.mjs [--serial emulator-5554]\n');
      process.exit(0);
    } else {
      throw new Error(`Unknown or incomplete argument: ${argument}`);
    }
  }
  return parsed;
}

function findAdbPath() {
  const sdkRoot = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  const candidates = [
    sdkRoot && path.join(sdkRoot, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'),
    path.join(homedir(), 'AppData', 'Local', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  ].filter(Boolean);
  const result = candidates.find((candidate) => existsSync(candidate));
  if (!result) throw new Error('Could not find adb under ANDROID_HOME or LOCALAPPDATA.');
  return result;
}

function adbArgs(...args) {
  return ['-s', options.serial, ...args];
}

async function adb(...args) {
  const { stdout } = await execFile(adbPath, adbArgs(...args), { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 });
  return stdout.trim();
}

async function maybeAdb(...args) {
  try {
    return await adb(...args);
  } catch {
    return '';
  }
}

async function waitFor(description, read, accept, timeoutMs = ordinaryTimeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const value = await read();
      if (accept(value)) return value;
    } catch {
      // Device and WebView can be briefly unavailable during force-stop and reboot.
    }
    await delay(500);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeHash(value) {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}

function assertSamePrivatePayload(actual, expected, message) {
  assert.ok(safeHash(actual) === safeHash(expected), message);
}

// Read through the existing plugin connection, or open a temporary one after relaunch.
async function readSqlStores(cdp) {
  return cdp.evaluate(`(async () => {
    const plugin = globalThis.Capacitor?.Plugins?.CapacitorSQLite;
    if (!plugin?.query) throw new Error('CapacitorSQLite query API is unavailable.');
    const database = ${JSON.stringify(databaseName)};
    const run = async (statement) => {
      const result = await plugin.query({ database, readonly: false, statement, values: [] });
      if (!result || !Array.isArray(result.values)) throw new Error('SQLite returned an invalid query result.');
      return result.values;
    };
    const read = async () => {
      // Startup migrations may still be creating these tables after a fresh install.
      const tables = await run("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sync_record_views'");
      if (tables.length === 0) throw new Error('Native task schema is not initialized.');
      return {
        tasks: await run("SELECT *, entity_id AS task_id, json_extract(record_json, '$.title') AS title FROM sync_record_views WHERE entity_type = 'task' ORDER BY entity_id"),
        documents: await run("SELECT *, entity_id AS task_id FROM sync_record_documents WHERE entity_type = 'task' ORDER BY entity_id"),
        uploads: await run("SELECT *, entity_id AS task_id FROM sync_record_uploads WHERE entity_type = 'task' ORDER BY entity_id"),
        receipts: await run("SELECT *, entity_id AS task_id FROM sync_record_receipts WHERE entity_type = 'task' ORDER BY request_id"),
      };
    };
    try {
      return await read();
    } catch {
      await plugin.createConnection({ database, encrypted: false, mode: 'no-encryption', version: 1, readonly: false });
      await plugin.open({ database, readonly: false });
      try { return await read(); } finally { await plugin.closeConnection({ database, readonly: false }); }
    }
  })()`);
}

async function getStatus(cdp) {
  return cdp.evaluate(`(() => {
    // Status regions and toasts carry confirmations. A toast's content is an alert, so only other alerts are errors.
    const toast = '[role="alertdialog"] [role="alert"]';
    const status = [...document.querySelectorAll('[role="status"], ' + toast)].map((region) => region.textContent.trim()).filter(Boolean).join(' ');
    const error = [...document.querySelectorAll('[role="alert"]')].find((alert) => !alert.matches(toast))?.textContent?.trim() ?? '';
    return { status, error, ready: Boolean(document.querySelector('main')) };
  })()`);
}

async function waitForAppReady(cdp) {
  await waitFor('task entry form', () => getStatus(cdp), (value) => value.ready);
}

function assertExistingRowsPreserved(actual, original) {
  for (const table of ['tasks', 'documents', 'uploads', 'receipts']) {
    for (const expected of original[table]) {
      const row = actual[table].find(candidate => candidate.task_id === expected.task_id && candidate.request_id === expected.request_id);
      assert.ok(row, 'An existing SQLite row disappeared after save.');
      assertSamePrivatePayload(row, expected, 'An existing SQLite row changed after save.');
    }
  }
}

async function findPid() {
  const result = await maybeAdb('shell', 'pidof', packageId);
  return result.split(/\s+/).filter(Boolean)[0] ?? '';
}

async function launchApp() {
  return waitFor('Moddue activity and process', async () => {
    await adb('shell', 'am', 'start', '-n', `${packageId}/.MainActivity`);
    return findPid();
  }, pid => Boolean(pid), bootTimeoutMs);
}

async function allocateLocalPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (!address || typeof address === 'string') throw new Error('Could not allocate a local debugging port.');
  return address.port;
}

async function connectWebView(pid) {
  const port = await allocateLocalPort();
  const socketName = `webview_devtools_remote_${pid}`;
  await adb('forward', `tcp:${port}`, `localabstract:${socketName}`);
  const forward = { port, socketName };
  activeForwards.add(forward);
  const targets = await waitFor('WebView debugging target', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    if (!response.ok) throw new Error('WebView target lookup failed.');
    return response.json();
  }, (value) => Array.isArray(value) && value.some((target) => target.webSocketDebuggerUrl));
  const target = targets.find((entry) => entry.webSocketDebuggerUrl);
  const session = await CdpSession.connect(target.webSocketDebuggerUrl);
  session.forward = forward;
  activeSessions.add(session);
  await session.call('Runtime.enable');
  await session.call('Page.enable');
  return session;
}

async function closeSession(session) {
  if (!session) return;
  activeSessions.delete(session);
  session.close();
  if (session.forward) await removeForward(session.forward);
}

async function removeForward(forward) {
  activeForwards.delete(forward);
  await maybeAdb('forward', '--remove', `tcp:${forward.port}`);
}

async function captureNetworkState() {
  const [wifi, mobile] = await Promise.all([
    adb('shell', 'settings', 'get', 'global', 'wifi_on'),
    adb('shell', 'settings', 'get', 'global', 'mobile_data'),
  ]);
  return { wifi, mobile };
}

async function disableNetwork() {
  await adb('shell', 'svc', 'wifi', 'disable');
  await adb('shell', 'svc', 'data', 'disable');
  await waitFor('Wi-Fi and mobile data settings disabled', captureNetworkState, (state) => state.wifi === '0' && state.mobile === '0');
}

async function assertNetworkDisabled() {
  const state = await captureNetworkState();
  assert.ok(state.wifi === '0' && state.mobile === '0', 'Wi-Fi or mobile data became enabled.');
}

async function restoreNetworkState() {
  if (!originalNetwork) return;
  if (originalNetwork.wifi === '1') await maybeAdb('shell', 'svc', 'wifi', 'enable');
  else if (originalNetwork.wifi === '0') await maybeAdb('shell', 'svc', 'wifi', 'disable');
  if (originalNetwork.mobile === '1') await maybeAdb('shell', 'svc', 'data', 'enable');
  else if (originalNetwork.mobile === '0') await maybeAdb('shell', 'svc', 'data', 'disable');
}

async function currentBootId() {
  return adb('shell', 'cat', '/proc/sys/kernel/random/boot_id');
}

async function waitForBoot(previousBootId) {
  await waitFor('Android reboot and boot completion', async () => {
    const [complete, bootId] = await Promise.all([
      maybeAdb('shell', 'getprop', 'sys.boot_completed'),
      maybeAdb('shell', 'cat', '/proc/sys/kernel/random/boot_id'),
    ]);
    return { complete, bootId };
  }, (value) => value.complete === '1' && Boolean(value.bootId) && value.bootId !== previousBootId, bootTimeoutMs);
}

async function saveUniqueTask(cdp, title) {
  const form = 'form[aria-label="Create task"]';
  await cdp.evaluate(`(() => { history.pushState(null, '', '/add-task'); dispatchEvent(new PopStateEvent('popstate')); return true; })()`);
  await waitFor('Add task form', () => cdp.evaluate(`Boolean(document.querySelector('${form} input[name="title"]'))`), Boolean);
  await cdp.evaluate(`(() => {
    const input = document.querySelector('${form} input[name="title"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) throw new Error('Native input setter is unavailable.');
    setter.call(input, ${JSON.stringify(title)});
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ${JSON.stringify(title)} }));
    // The deadline is on by default and needs a date; turn it off to save an undated task.
    const deadline = document.querySelector('${form} [role="switch"]');
    if (deadline.checked) deadline.click();
    return true;
  })()`);
  await waitFor('deadline switched off', () => cdp.evaluate(`document.querySelector('${form} [role="switch"]').checked`), (checked) => checked === false);
  await cdp.evaluate(`(() => { document.querySelector('${form}').requestSubmit(); return true; })()`);
  await waitFor('local task save confirmation', () => getStatus(cdp), (value) => {
    if (value.error) throw new Error('Task save showed a local storage error.');
    return value.status.includes('Task saved on this device.');
  });
}

async function assertSqlUnchanged(cdp, expected) {
  const actual = await waitFor('reopened native task stores', () => readSqlStores(cdp), value => Array.isArray(value.receipts));
  assertSamePrivatePayload(actual, expected, 'Native state, view, uploads or receipts changed across restart.');
}

class CdpSession {
  #socket;
  #nextId = 1;
  #pending = new Map();

  static async connect(url) {
    const socket = new WebSocket(url);
    const session = new CdpSession(socket);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error('Could not connect to WebView debugging socket.')), { once: true });
    });
    return session;
  }

  constructor(socket) {
    this.#socket = socket;
    socket.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const pending = this.#pending.get(message.id);
      if (!pending) return;
      this.#pending.delete(message.id);
      clearTimeout(pending.timeout);
      if (message.error) pending.reject(new Error(`WebView command failed: ${pending.method}`));
      else pending.resolve(message.result);
    });
    socket.addEventListener('close', () => {
      for (const pending of this.#pending.values()) {
        clearTimeout(pending.timeout);
        pending.reject(new Error('WebView debugging socket closed.'));
      }
      this.#pending.clear();
    });
  }

  call(method, params = {}) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`Timed out waiting for WebView command: ${method}`));
      }, ordinaryTimeoutMs);
      this.#pending.set(id, { resolve, reject, timeout, method });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const response = await this.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (response.exceptionDetails || response.result?.subtype === 'error') {
      throw new Error('WebView evaluation failed.');
    }
    return response.result?.value;
  }

  close() {
    if (this.#socket.readyState === WebSocket.OPEN || this.#socket.readyState === WebSocket.CONNECTING) this.#socket.close();
  }
}

let cdp;
let originalSql;
let expectedSql;
let initialPid;
let initialBootId;

try {
  process.stdout.write(`Using Android serial ${options.serial}.\n`);
  await waitFor('emulator online', async () => adb('get-state'), (state) => state === 'device', bootTimeoutMs);
  initialBootId = await currentBootId();
  originalNetwork = await captureNetworkState();

  initialPid = await findPid();
  if (!initialPid) initialPid = await launchApp();
  cdp = await connectWebView(initialPid);
  await waitForAppReady(cdp);
  originalSql = await waitFor('SQLite task schema', () => readSqlStores(cdp), value => Array.isArray(value.receipts));

  await disableNetwork();
  await assertNetworkDisabled();
  const title = `Offline lifecycle ${randomUUID()}`;
  await saveUniqueTask(cdp, title);
  process.stdout.write('Local save committed; verifying exact SQLite snapshots.\n');
  const savedSql = await readSqlStores(cdp);
  assertExistingRowsPreserved(savedSql, originalSql);
  const newTask = savedSql.tasks.find(row => row.title === title);
  assert.ok(newTask, 'New task is missing from SQLite after save.');
  const receipt = savedSql.receipts.find(row => row.task_id === newTask.task_id);
  const upload = savedSql.uploads.find(row => row.task_id === newTask.task_id);
  const document = savedSql.documents.find(row => row.task_id === newTask.task_id);
  assert.ok(receipt && upload && document, 'Native state, upload candidate or receipt is missing.');
  assertSamePrivatePayload(JSON.parse(receipt.result).record.title, title, 'Receipt differs from saved task.');
  assert.ok(document.body === upload.body, 'Pending snapshot differs from native state.');
  expectedSql = savedSql;
  for (const table of ['tasks', 'documents', 'uploads', 'receipts']) {
    assert.equal(expectedSql[table].length, originalSql[table].length + 1, 'Each native store must gain exactly one row.');
  }

  await disableNetwork();
  await assertNetworkDisabled();
  await closeSession(cdp);
  cdp = undefined;

  await adb('shell', 'am', 'force-stop', packageId);
  await waitFor('force-stopped process', findPid, (pid) => !pid);
  const forceStopPid = await launchApp();
  assert.ok(forceStopPid !== initialPid, 'App process ID did not change after force-stop.');
  cdp = await connectWebView(forceStopPid);
  await waitForAppReady(cdp);
  await assertSqlUnchanged(cdp, expectedSql);
  await assertNetworkDisabled();
  process.stdout.write('Force-stop and relaunch retained exact stores while offline.\n');
  await closeSession(cdp);
  cdp = undefined;

  await adb('reboot');
  await waitForBoot(initialBootId);
  await waitFor('emulator online after reboot', async () => adb('get-state'), (state) => state === 'device', bootTimeoutMs);
  await assertNetworkDisabled();
  const rebootPid = await launchApp();
  assert.ok(rebootPid !== forceStopPid, 'App process ID did not change after emulator reboot.');
  cdp = await connectWebView(rebootPid);
  await waitForAppReady(cdp);
  await assertSqlUnchanged(cdp, expectedSql);
  process.stdout.write('Reboot retained exact stores while offline.\n');
} finally {
  if (cdp) await closeSession(cdp);
  for (const session of activeSessions) session.close();
  for (const forward of activeForwards) await removeForward(forward);
  await restoreNetworkState();
}

process.stdout.write('Native SQLite lifecycle verification passed. Payloads were not logged.\n');
