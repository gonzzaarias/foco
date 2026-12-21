// Registra qué cambió en el espacio de trabajo en cada guardado, sin tocar el resto de la aplicación:
//  - los registros nuevos o modificados reciben `modifiedAt` (fecha ISO);
//  - los registros que desaparecen quedan en `deleted` como { collection, id, at }.
// Esto permite, más adelante, combinar dos copias del espacio sin perder cambios ni resucitar lo borrado.
// Se compara contra la última versión guardada o cargada ("base"). Nunca modifica los datos que recibe.
import { SCHEMA_VERSION, TRACKED_COLLECTIONS, isFromNewerVersion } from './schema';

export const TOMBSTONE_RETENTION_DAYS = 180;
const STAMP = 'modifiedAt';

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
const isRecord = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value) && typeof value.id === 'string' && value.id !== '';
const keyOf = (collection, id) => `${collection}\u0000${id}`;

export function createChangeTracker({ now = () => new Date().toISOString() } = {}) {
  let base = null;
  const signatures = new WeakMap();
  const signature = record => {
    let value = signatures.get(record);
    if (value === undefined) { const { [STAMP]: ignored, ...rest } = record; value = stable(rest); signatures.set(record, value); }
    return value;
  };

  return {
    // Fija la versión de referencia (al cargar, o después de restaurar una copia).
    rebase(workspace) { base = workspace && typeof workspace === 'object' ? workspace : null; },

    // Devuelve el espacio listo para guardar, con marcas, y lo toma como nueva referencia.
    track(next) {
      if (!next || typeof next !== 'object' || isFromNewerVersion(next)) return next;
      if (!base) { base = { ...next, schemaVersion: SCHEMA_VERSION }; return base; }
      const at = now();
      const out = { ...next, schemaVersion: SCHEMA_VERSION };
      const deleted = new Map();
      for (const entry of Array.isArray(base.deleted) ? base.deleted : []) {
        if (entry && typeof entry.collection === 'string' && typeof entry.id === 'string') deleted.set(keyOf(entry.collection, entry.id), entry);
      }
      for (const collection of TRACKED_COLLECTIONS) {
        const nextList = next[collection];
        if (!Array.isArray(nextList)) continue; // si la colección no vino, no se asume que se borró
        const before = new Map();
        for (const record of Array.isArray(base[collection]) ? base[collection] : []) if (isRecord(record)) before.set(record.id, record);
        const present = new Set();
        out[collection] = nextList.map(record => {
          if (!isRecord(record)) return record;
          present.add(record.id);
          deleted.delete(keyOf(collection, record.id)); // volvió a existir
          const previous = before.get(record.id);
          if (previous && signature(previous) === signature(record)) return previous;
          return { ...record, [STAMP]: at };
        });
        for (const id of before.keys()) if (!present.has(id)) deleted.set(keyOf(collection, id), { collection, id, at });
      }
      const limit = new Date(at).getTime() - TOMBSTONE_RETENTION_DAYS * 86400000;
      const kept = [...deleted.values()].filter(entry => !(new Date(entry.at).getTime() < limit));
      if (kept.length || Array.isArray(base.deleted)) out.deleted = kept;
      base = out;
      return out;
    }
  };
}
