// Almacén cifrado en IndexedDB: guarda el descriptor de la bóveda y los dos grupos de datos (general y protegido)
// ya cifrados. Los dos grupos y la marca de confirmación se escriben en UNA sola transacción: o queda todo
// nuevo o queda todo como estaba; nunca un grupo de una generación y el otro de otra.
//
// El cifrado ocurre ANTES de abrir la transacción (WebCrypto es asíncrono): dentro de la transacción solo hay
// pedidos de IndexedDB, para que no se cierre antes de tiempo.
//
// Cada escritura conserva además la generación anterior, y se verifica leyendo de nuevo lo escrito.
export const DB_NAME = 'tramo-web-vault';
const DB_VERSION = 1;

export class StoreError extends Error {
  constructor(code, message, cause) { super(message); this.name = 'StoreError'; this.code = code; this.cause = cause; }
}

function mapError(error, fallbackMessage) {
  if (error instanceof StoreError) return error;
  if (error && (error.name === 'QuotaExceededError' || error.code === 22)) return new StoreError('quota', 'No hay espacio disponible en este navegador para guardar más datos.', error);
  return new StoreError('io', fallbackMessage, error);
}
const finished = tx => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('La operación fue cancelada.'));
});

export function createVaultStore({ indexedDB: factory = (typeof indexedDB === 'undefined' ? null : indexedDB), name = DB_NAME, now = () => new Date() } = {}) {
  let dbPromise = null;
  let lastCommitted = null; // { generation, general, protectedPart } de la última lectura o escritura confirmada

  const open = () => {
    if (!factory) return Promise.reject(new StoreError('unavailable', 'Este navegador no permite guardar los datos cifrados.'));
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const request = factory.open(name, DB_VERSION);
        request.onupgradeneeded = () => { request.result.createObjectStore('meta', { keyPath: 'key' }); request.result.createObjectStore('partitions', { keyPath: 'id' }); request.result.createObjectStore('files', { keyPath: 'id' }); };
        request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); dbPromise = null; }; resolve(db); };
        request.onerror = () => reject(new StoreError('unavailable', 'No se pudo abrir el almacenamiento cifrado.', request.error));
        request.onblocked = () => reject(new StoreError('unavailable', 'El almacenamiento cifrado está bloqueado por otra pestaña.'));
      }).catch(error => { dbPromise = null; throw error; });
    }
    return dbPromise;
  };

  async function readRecords(stores, reader) {
    const db = await open();
    const tx = db.transaction(stores, 'readonly');
    const out = reader(tx);
    await finished(tx);
    return out;
  }
  const getValue = request => { const box = { value: undefined }; request.onsuccess = () => { box.value = request.result; }; return box; };

  return {
    async readDescriptor() {
      try {
        const box = await readRecords(['meta'], tx => getValue(tx.objectStore('meta').get('descriptor')));
        return box.value ? box.value.value : null;
      } catch (error) { throw mapError(error, 'No se pudo leer la configuración de la bóveda.'); }
    },
    async writeDescriptor(descriptor) {
      try {
        const db = await open(); const tx = db.transaction(['meta'], 'readwrite');
        tx.objectStore('meta').put({ key: 'descriptor', value: descriptor });
        await finished(tx);
      } catch (error) { throw mapError(error, 'No se pudo guardar la configuración de la bóveda.'); }
    },
    async readCommit() {
      try { const box = await readRecords(['meta'], tx => getValue(tx.objectStore('meta').get('commit'))); return box.value || null; }
      catch (error) { throw mapError(error, 'No se pudo leer el estado del almacenamiento.'); }
    },
    // Lee la última generación confirmada. Si las tres partes no coinciden, usa la generación anterior si es consistente.
    async load() {
      try {
        const boxes = await readRecords(['meta', 'partitions'], tx => {
          const meta = tx.objectStore('meta'); const parts = tx.objectStore('partitions');
          return { commit: getValue(meta.get('commit')), general: getValue(parts.get('general')), protectedPart: getValue(parts.get('protected')), generalPrev: getValue(parts.get('general-prev')), protectedPrev: getValue(parts.get('protected-prev')) };
        });
        const commit = boxes.commit.value;
        if (!commit) return null;
        const g = boxes.general.value; const p = boxes.protectedPart.value;
        if (g && p && g.generation === commit.generation && p.generation === commit.generation) {
          lastCommitted = { generation: commit.generation, general: g.sealed, protectedPart: p.sealed };
          return { generation: commit.generation, general: g.sealed, protectedPart: p.sealed, migration: commit.migration || null, recovered: false };
        }
        const gp = boxes.generalPrev.value; const pp = boxes.protectedPrev.value;
        if (gp && pp && gp.generation === pp.generation) {
          lastCommitted = { generation: gp.generation, general: gp.sealed, protectedPart: pp.sealed };
          return { generation: gp.generation, general: gp.sealed, protectedPart: pp.sealed, migration: null, recovered: true };
        }
        throw new StoreError('inconsistent', 'Los datos guardados no coinciden entre sí. No se modificó nada.');
      } catch (error) { throw mapError(error, 'No se pudieron leer los datos guardados.'); }
    },
    // Escribe los dos grupos y la confirmación en una transacción y verifica lo escrito. `general` y `protectedPart` ya vienen cifrados.
    // `dropPrevious` borra la generación anterior en la misma transacción: se usa cuando la protección se amplía, para que
    // no quede una copia legible de lo que acaba de pasar a estar protegido.
    async commit({ generation, general, protectedPart, migration = null, dropPrevious = false }) {
      if (!Number.isInteger(generation) || generation < 1) throw new StoreError('invalid', 'La generación de datos no es válida.');
      if (typeof general !== 'string' || (protectedPart !== null && typeof protectedPart !== 'string')) throw new StoreError('invalid', 'Los datos a guardar no están cifrados.');
      try {
        const db = await open();
        const tx = db.transaction(['meta', 'partitions'], 'readwrite');
        const done = finished(tx);
        done.catch(() => {}); // el error se informa más abajo, no como promesa sin atender
        try {
          const parts = tx.objectStore('partitions');
          parts.put({ id: 'general', generation, sealed: general });
          parts.put({ id: 'protected', generation, sealed: protectedPart });
          if (dropPrevious) { parts.delete('general-prev'); parts.delete('protected-prev'); }
          else if (lastCommitted) {
            parts.put({ id: 'general-prev', generation: lastCommitted.generation, sealed: lastCommitted.general });
            parts.put({ id: 'protected-prev', generation: lastCommitted.generation, sealed: lastCommitted.protectedPart });
          }
          tx.objectStore('meta').put({ key: 'commit', generation, at: now().toISOString(), migration });
        } catch (error) { try { tx.abort(); } catch { /* ya estaba cerrada */ } throw error; }
        await done;
        // Verificación: se vuelve a leer y debe coincidir exactamente con lo escrito.
        const check = await readRecords(['meta', 'partitions'], tx2 => ({ commit: getValue(tx2.objectStore('meta').get('commit')), general: getValue(tx2.objectStore('partitions').get('general')), protectedPart: getValue(tx2.objectStore('partitions').get('protected')) }));
        if (!check.commit.value || check.commit.value.generation !== generation || !check.general.value || check.general.value.sealed !== general || check.general.value.generation !== generation
          || !check.protectedPart.value || check.protectedPart.value.sealed !== protectedPart || check.protectedPart.value.generation !== generation) {
          throw new StoreError('verify-failed', 'No se pudo verificar lo guardado. Los datos anteriores no se borraron.');
        }
        lastCommitted = { generation, general, protectedPart };
        return { generation };
      } catch (error) { throw mapError(error, 'No se pudieron guardar los datos cifrados.'); }
    },
    // Adjuntos cifrados: cada registro es { id, projectId, size, name (cifrado), bytes (cifrados) }.
    async putFile(record) {
      try { const db = await open(); const tx = db.transaction(['files'], 'readwrite'); tx.objectStore('files').put(record); await finished(tx); }
      catch (error) { throw mapError(error, 'No se pudo guardar el archivo cifrado.'); }
    },
    async getFile(id) {
      try { const box = await readRecords(['files'], tx => getValue(tx.objectStore('files').get(id))); return box.value || null; }
      catch (error) { throw mapError(error, 'No se pudo leer el archivo cifrado.'); }
    },
    async deleteFile(id) {
      try { const db = await open(); const tx = db.transaction(['files'], 'readwrite'); tx.objectStore('files').delete(id); await finished(tx); }
      catch (error) { throw mapError(error, 'No se pudo borrar el archivo cifrado.'); }
    },
    async listFiles() {
      try { const box = await readRecords(['files'], tx => getValue(tx.objectStore('files').getAll())); return (box.value || []).map(({ id, projectId, size }) => ({ id, projectId, size })); }
      catch (error) { throw mapError(error, 'No se pudieron leer los archivos cifrados.'); }
    },
    // Actualiza solo la marca de migración de la confirmación vigente (una transacción, sin tocar los datos).
    async setMigration(migration) {
      try {
        const db = await open(); const tx = db.transaction(['meta'], 'readwrite');
        const meta = tx.objectStore('meta');
        const request = meta.get('commit');
        request.onsuccess = () => { if (request.result) meta.put({ ...request.result, migration }); };
        await finished(tx);
      } catch (error) { throw mapError(error, 'No se pudo actualizar el estado de la migración.'); }
    },
    async clear() {
      try {
        const db = await open(); const tx = db.transaction(['meta', 'partitions', 'files'], 'readwrite');
        tx.objectStore('meta').clear(); tx.objectStore('partitions').clear(); tx.objectStore('files').clear();
        await finished(tx); lastCommitted = null;
      } catch (error) { throw mapError(error, 'No se pudo borrar el almacenamiento cifrado.'); }
    },
    close() { if (dbPromise) dbPromise.then(db => db.close()).catch(() => {}); dbPromise = null; }
  };
}
