// Acceso al almacén común de adjuntos (el de siempre, sin cifrar) y a la copia para deshacer una restauración.
// Es la misma base y los mismos nombres que usa webBridge.js, para que ambos lean y escriban los mismos datos.
const FILES_DB = 'tramo-web-files';
const FILES_STORE = 'files';
const SNAPSHOT_DB = 'tramo-web-backups';
const SNAPSHOT_STORE = 'snapshots';

function openDb(factory, name, storeName) {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir el almacenamiento.'));
  });
}
async function run(factory, name, storeName, mode, action) {
  const db = await openDb(factory, name, storeName);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const request = action(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('Operación cancelada.'));
    });
  } finally { db.close(); }
}

export function createCommonFiles(factory = (typeof indexedDB === 'undefined' ? null : indexedDB)) {
  const need = () => { if (!factory) throw new Error('Este navegador no permite guardar archivos.'); return factory; };
  return {
    getAll: () => run(need(), FILES_DB, FILES_STORE, 'readonly', store => store.getAll()),
    get: id => run(need(), FILES_DB, FILES_STORE, 'readonly', store => store.get(id)),
    put: record => run(need(), FILES_DB, FILES_STORE, 'readwrite', store => store.put(record)),
    delete: id => run(need(), FILES_DB, FILES_STORE, 'readwrite', store => store.delete(id))
  };
}

// La copia para deshacer una restauración guarda el espacio completo sin cifrar: se elimina al activar la protección.
export function clearRestoreSnapshots(factory = (typeof indexedDB === 'undefined' ? null : indexedDB)) {
  if (!factory) return Promise.resolve();
  return run(factory, SNAPSHOT_DB, SNAPSHOT_STORE, 'readwrite', store => store.clear());
}
