import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

const execFile = promisify(execFileCallback);
const packageId = 'com.moddue.app';
const databaseName = 'moddue-sqlite-prototype';
const legacyDatabaseName = 'moddue-task-prototype';
const ordinaryTimeoutMs = 15_000;
const bootTimeoutMs = 150_000;

const options = parseArguments(process.argv.slice(2));
const adbPath = findAdbPath();
const baseline = options.baseline ? await readBaseline(options.baseline) : undefined;
const activeSessions = new Set();
const activeForwards = new Set();
let originalNetwork;

function parseArguments(args) {
  const parsed = { serial: 'emulator-5554', baseline: undefined };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--serial' && args[index + 1]) parsed.serial = args[++index];
    else if (argument === '--baseline' && args[index + 1]) parsed.baseline = path.resolve(args[++index]);
    else if (argument === '--help' || argument === '-h') {
      process.stdout.write('Usage: node tests/androidSqliteLifecycle.mjs [--serial emulator-5554] [--baseline path.json]\n');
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

async function readBaseline(filePath) {
  const parsed = JSON.parse(await readFile(filePath, 'utf8'));
  if (!parsed || !Array.isArray(parsed.tasks) || !Array.isArray(parsed.ops)) {
    throw new Error('Baseline must contain tasks and ops arrays.');
  }
  return parsed;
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
  return createHash('sha256').update(JSON.stringify(canonicalize(value))).digest('hex');
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
  }
  return value;
}

function sortById(rows) {
  return [...rows].sort((left, right) => String(left.id).localeCompare(String(right.id)));
}

function assertSamePrivatePayload(actual, expected, message) {
  assert.ok(safeHash(actual) === safeHash(expected), message);
}

function expectedBaselineTasks(data) {
  return sortById(data.tasks.map((task) => ({
    id: task.id,
    title: task.title,
    created_at: task.createdAt ?? task.created_at,
  })));
}

function expectedBaselineOperations(data) {
  return sortById(data.ops.map((operation) => ({
    id: operation.id,
    type: operation.type,
    task_json: typeof operation.task_json === 'string'
      ? operation.task_json
      : JSON.stringify(operation.task),
  })));
}

function sqlTaskSnapshot(rows) {
  return sortById(rows.map((row) => ({ id: row.id, title: row.title, created_at: row.created_at })));
}

function sqlOperationSnapshot(rows) {
  return sortById(rows.map((row) => ({ id: row.id, type: row.type, task_json: row.task_json })));
}

async function readLegacyStores(cdp) {
  const result = await cdp.evaluate(`(async () => {
    if (typeof indexedDB.databases !== 'function') return { available: false };
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === ${JSON.stringify(legacyDatabaseName)})) {
      return { available: false };
    }
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open(${JSON.stringify(legacyDatabaseName)});
      request.onupgradeneeded = () => {
        request.transaction.abort();
        reject(new Error('Refusing to create or upgrade the legacy database during verification.'));
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Legacy database open was blocked.'));
    });
    try {
      if (!database.objectStoreNames.contains('tasks') || !database.objectStoreNames.contains('pendingOperations')) {
        throw new Error('Legacy database is missing an expected store.');
      }
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(['tasks', 'pendingOperations'], 'readonly');
        const tasks = transaction.objectStore('tasks').getAll();
        const operations = transaction.objectStore('pendingOperations').getAll();
        transaction.oncomplete = () => resolve({ available: true, tasks: tasks.result, ops: operations.result });
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  })()`);
  return result;
}

async function readSqlStores(cdp) {
  return cdp.evaluate(`(async () => {
    const plugin = globalThis.Capacitor?.Plugins?.CapacitorSQLite;
    if (!plugin?.query) throw new Error('CapacitorSQLite query API is unavailable.');
    const run = async (statement) => {
      const result = await plugin.query({
        database: ${JSON.stringify(databaseName)},
        readonly: false,
        statement,
        values: [],
      });
      if (!result || !Array.isArray(result.values)) throw new Error('SQLite returned an invalid query result.');
      return result.values;
    };
    const tasks = await run('SELECT id, title, created_at FROM tasks ORDER BY id');
    const operations = await run('SELECT id, type, task_json FROM pending_operations ORDER BY id');
    return { tasks, operations };
  })()`);
}

async function getStatus(cdp) {
  return cdp.evaluate(`(() => {
    const status = document.querySelector('[role="status"]')?.textContent?.trim() ?? '';
    const error = document.querySelector('[role="alert"]')?.textContent?.trim() ?? '';
    const input = document.querySelector('form[aria-label="Create task"] input');
    return { status, error, ready: Boolean(input) };
  })()`);
}

async function waitForAppReady(cdp) {
  await waitFor('task entry form', () => getStatus(cdp), (value) => value.ready);
}

async function assertLegacyUnchanged(cdp, expected) {
  const actual = await readLegacyStores(cdp);
  if (!expected) return actual;
  assert.ok(actual.available, 'Legacy IndexedDB database disappeared.');
  assertSamePrivatePayload(sortById(actual.tasks), sortById(expected.tasks), 'Legacy task records changed.');
  assertSamePrivatePayload(sortById(actual.ops), sortById(expected.ops), 'Legacy pending operations changed.');
  return actual;
}

function assertBaselineImported(rows, data) {
  const tasks = sqlTaskSnapshot(rows.tasks);
  const operations = sqlOperationSnapshot(rows.operations);
  for (const expected of expectedBaselineTasks(data)) {
    const actual = tasks.find((row) => row.id === expected.id);
    assert.ok(actual, 'A baseline task is missing from SQLite.');
    assertSamePrivatePayload(actual, expected, 'A baseline task differs in SQLite.');
  }
  for (const expected of expectedBaselineOperations(data)) {
    const actual = operations.find((row) => row.id === expected.id);
    assert.ok(actual, 'A baseline pending operation is missing from SQLite.');
    const normalized = { ...actual, task_json: JSON.parse(actual.task_json) };
    const expectedNormalized = { ...expected, task_json: JSON.parse(expected.task_json) };
    assertSamePrivatePayload(normalized, expectedNormalized, 'A baseline pending operation differs in SQLite.');
  }
}

function assertExistingRowsPreserved(actual, original) {
  const tasks = sqlTaskSnapshot(actual.tasks);
  const operations = sqlOperationSnapshot(actual.operations);
  for (const expected of original.tasks) {
    const row = tasks.find((candidate) => candidate.id === expected.id);
    assert.ok(row, 'An existing SQLite task disappeared after save.');
    assertSamePrivatePayload(row, expected, 'An existing SQLite task changed after save.');
  }
  for (const expected of original.operations) {
    const row = operations.find((candidate) => candidate.id === expected.id);
    assert.ok(row, 'An existing SQLite pending operation disappeared after save.');
    assertSamePrivatePayload(row, expected, 'An existing SQLite pending operation changed after save.');
  }
}

async function findPid() {
  const result = await maybeAdb('shell', 'pidof', packageId);
  return result.split(/\s+/).filter(Boolean)[0] ?? '';
}

async function launchApp() {
  await adb('shell', 'am', 'start', '-n', `${packageId}/.MainActivity`);
  return waitFor('Moddue process', findPid, (pid) => Boolean(pid));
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
  const submit = `(() => {
    const form = document.querySelector('form[aria-label="Create task"]');
    const input = form?.querySelector('input');
    if (!form || !input) throw new Error('Task form is unavailable.');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) throw new Error('Native input setter is unavailable.');
    setter.call(input, ${JSON.stringify(title)});
    input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ${JSON.stringify(title)} }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    form.requestSubmit();
    return true;
  })()`;
  await cdp.evaluate(submit);
  const status = await waitFor('local task save confirmation', () => getStatus(cdp), (value) => {
    if (value.error) throw new Error('Task save showed a local storage error.');
    return /Saved on this device\. \d+ tasks? total\./.test(value.status);
  });
  const savedCount = Number(status.status.match(/(\d+) tasks? total\./)?.[1]);
  assert.ok(Number.isSafeInteger(savedCount) && savedCount > 0, 'Saved task count was not reported.');
  return savedCount;
}

async function waitForSavedCount(cdp, expectedCount) {
  await waitFor('saved task count after restart', async () => {
    const state = await getStatus(cdp);
    if (state.error) throw new Error('Task count read showed a local storage error.');
    return state;
  }, (state) => {
    const match = state.status.match(/^(\d+) tasks? saved on this device\.$/);
    return Boolean(match && Number(match[1]) === expectedCount);
  });
}

async function assertSqlUnchanged(cdp, expected) {
  const actual = await readSqlStores(cdp);
  assertSamePrivatePayload(sqlTaskSnapshot(actual.tasks), expected.tasks, 'SQLite tasks changed across restart.');
  assertSamePrivatePayload(sqlOperationSnapshot(actual.operations), expected.operations, 'SQLite pending operations changed across restart.');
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
let originalLegacy;
let expectedSql;
let expectedCount;
let initialPid;
let initialBootId;

try {
  process.stdout.write(`Using Android serial ${options.serial}.\n`);
  if (baseline) process.stdout.write(`Baseline loaded: ${baseline.tasks.length} tasks, ${baseline.ops.length} pending operations.\n`);
  await waitFor('emulator online', async () => adb('get-state'), (state) => state === 'device', bootTimeoutMs);
  initialBootId = await currentBootId();
  originalNetwork = await captureNetworkState();

  initialPid = await findPid();
  if (!initialPid) initialPid = await launchApp();
  cdp = await connectWebView(initialPid);
  await waitForAppReady(cdp);
  let startingSql = await waitFor('SQLite task schema', () => readSqlStores(cdp), (value) => Array.isArray(value.tasks) && Array.isArray(value.operations));
  if (baseline) {
    await waitFor('legacy import into SQLite', async () => {
      const rows = await readSqlStores(cdp);
      try {
        assertBaselineImported(rows, baseline);
        return rows;
      } catch {
        return undefined;
      }
    }, Boolean);
    startingSql = await readSqlStores(cdp);
    assertBaselineImported(startingSql, baseline);
  }
  originalSql = {
    tasks: sqlTaskSnapshot(startingSql.tasks),
    operations: sqlOperationSnapshot(startingSql.operations),
  };
  originalLegacy = await readLegacyStores(cdp);
  if (baseline) {
    assertSamePrivatePayload(sortById(originalLegacy.tasks ?? []), sortById(baseline.tasks), 'Legacy task records differ from baseline.');
    assertSamePrivatePayload(sortById(originalLegacy.ops ?? []), sortById(baseline.ops), 'Legacy pending operations differ from baseline.');
  }

  const title = `Offline lifecycle ${randomUUID()}`;
  expectedCount = await saveUniqueTask(cdp, title);
  process.stdout.write('Local save committed; verifying exact SQLite and legacy-store snapshots.\n');
  const savedSql = await readSqlStores(cdp);
  assertExistingRowsPreserved(savedSql, originalSql);
  const newTask = savedSql.tasks.find((row) => row.title === title);
  assert.ok(newTask, 'New task is missing from SQLite after save.');
  const newOperation = savedSql.operations.find((row) => row.id === newTask.id);
  assert.ok(newOperation, 'New task pending operation is missing from SQLite.');
  const operationTask = JSON.parse(newOperation.task_json);
  assertSamePrivatePayload(operationTask, { id: newTask.id, title: newTask.title, createdAt: newTask.created_at }, 'New task operation payload differs from task row.');
  expectedSql = {
    tasks: sqlTaskSnapshot(savedSql.tasks),
    operations: sqlOperationSnapshot(savedSql.operations),
  };
  assert.ok(expectedCount === expectedSql.tasks.length, 'Saved UI count differs from SQLite task count.');
  if (baseline) assertBaselineImported(savedSql, baseline);
  await assertLegacyUnchanged(cdp, originalLegacy);
  assert.ok(expectedSql.tasks.length === originalSql.tasks.length + 1, 'SQLite task count did not increase by one.');
  assert.ok(expectedSql.operations.length === originalSql.operations.length + 1, 'SQLite operation count did not increase by one.');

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
  await waitForSavedCount(cdp, expectedCount);
  await assertSqlUnchanged(cdp, expectedSql);
  await assertLegacyUnchanged(cdp, originalLegacy);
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
  await waitForSavedCount(cdp, expectedCount);
  await assertSqlUnchanged(cdp, expectedSql);
  await assertLegacyUnchanged(cdp, originalLegacy);
  process.stdout.write('Reboot retained exact stores and saved count while offline.\n');
} finally {
  if (cdp) await closeSession(cdp);
  for (const session of activeSessions) session.close();
  for (const forward of activeForwards) await removeForward(forward);
  await restoreNetworkState();
}

process.stdout.write('Native SQLite lifecycle verification passed. Payloads were not logged.\n');
