// The designer's own glTF Preview Host (ADR 0038), kept in IndexedDB (too big for the autosave's localStorage):
// one model at a time. The autosave only says the Preview Host is 'gltf'; when the model is gone (cleared
// site data, another browser), the preview falls back to the Wall.

const DB_NAME = 'tree-editor';
const STORE = 'preview-host';
const KEY = 'gltf';

/** The stored model: its file name and bytes (.glb, or a self-contained .gltf). */
export interface HostModel {
  name: string;
  data: ArrayBuffer;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** Keeps `model` as the own glTF Preview Host (replacing the one before). */
export async function saveHostModel(model: HostModel): Promise<void> {
  await run('readwrite', (store) => store.put(model, KEY));
}

/** The own glTF Preview Host, or null when there is none (or IndexedDB cannot be used). */
export async function loadHostModel(): Promise<HostModel | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const model = (await run('readonly', (store) => store.get(KEY))) as HostModel | undefined;
    return model && model.data instanceof ArrayBuffer ? model : null;
  } catch {
    return null;
  }
}
