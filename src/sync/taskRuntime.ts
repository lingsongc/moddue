import { initializeWasm, isWasmInitialized } from '@automerge/automerge';

let initializing: Promise<void> | undefined;

/** Vite uses the slim entrypoint; Node's default entrypoint is already initialized. */
export async function initializeTaskRuntime(): Promise<void> {
  if (isWasmInitialized()) return;
  initializing ??= import('@automerge/automerge/automerge.wasm?url')
    .then(({ default: url }) => initializeWasm(url))
    .catch(error => { initializing = undefined; throw error; });
  await initializing;
}
