// Adjuntos de los proyectos con protección. Un archivo vive en uno de dos lugares:
//  - almacén común (el de siempre, sin cifrar): archivos de lo que NO está protegido;
//  - almacén cifrado de la bóveda: nombre y contenido cifrados con la clave protegida.
// Mover un archivo entre los dos es una operación segura: se copia, se verifica leyendo y descifrando la copia,
// y recién entonces se borra el original. Si algo se interrumpe, queda el original (o los dos) y la próxima conciliación lo termina.
import { fromBase64, toBase64 } from '../crypto/webCrypto';

const bytesOf = value => (value instanceof Uint8Array ? value : new Uint8Array(value));
const sameBytes = (a, b) => { const x = bytesOf(a); const y = bytesOf(b); if (x.byteLength !== y.byteLength) return false; for (let i = 0; i < x.byteLength; i += 1) if (x[i] !== y[i]) return false; return true; };
const buffer = bytes => { const view = bytesOf(bytes); return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength); };

export class FileVaultError extends Error {
  constructor(code, message, cause) { super(message); this.name = 'FileVaultError'; this.code = code; this.cause = cause; }
}

// `plain`: { getAll(), get(id), put(record), delete(id) } sobre el almacén común. `store`: el almacén cifrado.
export function createFileVault({ plain, store }) {
  async function sealRecord(session, record) {
    const sealedBytes = await session.sealFileBytes(record.id, bytesOf(record.bytes));
    return { id: record.id, projectId: record.projectId, size: record.size, name: await session.sealFileName(record.id, record.name), bytes: toBase64(sealedBytes) };
  }
  async function openRecord(session, sealed) {
    return { id: sealed.id, projectId: sealed.projectId, size: sealed.size, name: await session.openFileName(sealed.id, sealed.name), bytes: buffer(await session.openFileBytes(sealed.id, fromBase64(sealed.bytes))) };
  }

  return {
    // Lista sin nombres ni contenido: solo identificadores y a qué carpeta pertenecen.
    async listMeta() {
      const common = (await plain.getAll()).map(({ id, projectId, size }) => ({ id, projectId, size, sealed: false }));
      const sealed = (await store.listFiles()).map(file => ({ ...file, sealed: true }));
      return [...common, ...sealed];
    },
    async get(id, session) {
      const common = await plain.get(id);
      if (common) return { ...common };
      const sealed = await store.getFile(id);
      if (!sealed) return null;
      if (!session) throw new FileVaultError('locked', 'El archivo está protegido: desbloqueá para abrirlo.');
      return openRecord(session, sealed);
    },
    // Guarda un archivo nuevo en el lugar que corresponda.
    async put(record, { sealed = false, session = null } = {}) {
      if (!sealed) return plain.put(record);
      if (!session) throw new FileVaultError('locked', 'No se pueden proteger archivos con el espacio bloqueado.');
      await store.putFile(await sealRecord(session, record));
      return undefined;
    },
    async remove(id) { await plain.delete(id); await store.deleteFile(id); },

    // Deja cada archivo donde corresponde según `protectedFileIds`. Con deleteOriginals=false solo copia y verifica (activación).
    // Nunca borra un original sin haber verificado antes su copia. Devuelve { moved, failed }.
    async reconcile({ protectedFileIds, session, deleteOriginals = true }) {
      if (!session) throw new FileVaultError('locked', 'Hace falta el espacio desbloqueado para ordenar los archivos protegidos.');
      const want = protectedFileIds instanceof Set ? protectedFileIds : new Set(protectedFileIds || []);
      const moved = []; const failed = [];
      for (const file of await plain.getAll()) {
        if (!want.has(file.id)) continue;
        try {
          const existing = await store.getFile(file.id);
          if (!existing) await store.putFile(await sealRecord(session, file));
          const copy = await openRecord(session, await store.getFile(file.id));
          if (copy.name !== file.name || !sameBytes(copy.bytes, file.bytes)) throw new FileVaultError('verify-failed', 'La copia cifrada no coincide con el original.');
          if (deleteOriginals) { await plain.delete(file.id); moved.push(file.id); }
        } catch (error) { failed.push({ id: file.id, error: error.message }); }
      }
      for (const meta of await store.listFiles()) {
        if (want.has(meta.id)) continue;
        try {
          const sealedRecord = await store.getFile(meta.id);
          const opened = await openRecord(session, sealedRecord);
          await plain.put(opened);
          const back = await plain.get(meta.id);
          if (!back || back.name !== opened.name || !sameBytes(back.bytes, opened.bytes)) throw new FileVaultError('verify-failed', 'La copia sin cifrar no coincide.');
          await store.deleteFile(meta.id); moved.push(meta.id);
        } catch (error) { failed.push({ id: meta.id, error: error.message }); }
      }
      if (failed.length) throw new FileVaultError('reconcile-failed', `No se pudieron ordenar ${failed.length} archivo(s). No se borró ningún original.`, failed);
      return { moved, failed };
    }
  };
}
