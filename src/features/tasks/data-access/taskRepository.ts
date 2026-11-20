export type PrototypeTask = {
  id: string;
  title: string;
  createdAt: string;
};

// Isolated feasibility data, not the production task schema or Drive protocol.
export function createTaskRepository(databaseName = 'moddue-task-prototype') {
  return {
    async save(task: PrototypeTask): Promise<number> {
      if (!task.id || !task.title.trim() || !Number.isFinite(Date.parse(task.createdAt))) {
        throw new Error('Enter a valid task title.');
      }
      const record = { ...task, title: task.title.trim() };
      const db = await openDatabase(databaseName);
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['tasks', 'pendingOperations'], 'readwrite');
        let total = 0;
        tx.oncomplete = () => { db.close(); resolve(total); };
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Local save was cancelled.')); };
        try {
          tx.objectStore('tasks').add(record);
          // A task must never commit without its durable outbound intent.
          tx.objectStore('pendingOperations').add({ id: record.id, type: 'create-task', task: record });
          const count = tx.objectStore('tasks').count();
          count.onsuccess = () => { total = count.result; };
        } catch (error) {
          tx.abort();
          reject(error);
        }
      });
    },
    async count(): Promise<number> {
      const db = await openDatabase(databaseName);
      return new Promise((resolve, reject) => {
        const tx = db.transaction('tasks');
        const request = tx.objectStore('tasks').count();
        tx.oncomplete = () => { db.close(); resolve(request.result); };
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Could not read local tasks.')); };
      });
    },
  };
}

function openDatabase(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      request.result.createObjectStore('tasks', { keyPath: 'id' });
      request.result.createObjectStore('pendingOperations', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Local storage is unavailable.'));
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Close other Moddue tabs and retry.'));
    };
  });
}
