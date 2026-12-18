// Capa de almacenamiento del espacio de trabajo. La aplicación solo conoce esta interfaz:
//   load()  -> { data, error, readOnly }
//   save(d) -> { ok, error? }
//   flush() -> espera a que termine lo que se esté guardando
// Cada modalidad es un adaptador con { id, load(), save(data) }. Hoy existe el local;
// otros (por ejemplo una cuenta) se registran sin cambiar la aplicación.
import { createLocalAdapter } from './localAdapter';
import { createSaveQueue } from './saveQueue';

export const STORAGE_MODE_KEY = 'tramo-storage-mode';
export const DEFAULT_STORAGE_MODE = 'local';
const SAVE_ERROR = 'No se pudieron guardar los cambios. Revisá el espacio disponible en tu equipo.';

export function readStorageMode() {
  try { return window.localStorage.getItem(STORAGE_MODE_KEY) || DEFAULT_STORAGE_MODE; }
  catch { return DEFAULT_STORAGE_MODE; }
}

function assertAdapter(id, adapter) {
  if (!adapter || typeof adapter.load !== 'function' || typeof adapter.save !== 'function') {
    throw new Error(`El adaptador de almacenamiento "${id}" debe tener load() y save().`);
  }
}

export function createWorkspaceStorage({ adapters = { [DEFAULT_STORAGE_MODE]: createLocalAdapter() }, mode = readStorageMode() } = {}) {
  Object.entries(adapters).forEach(([id, adapter]) => assertAdapter(id, adapter));
  // Si la modalidad pedida no está disponible se usa la local, que siempre conserva los datos del dispositivo.
  const resolvedMode = adapters[mode] ? mode : DEFAULT_STORAGE_MODE;
  const adapter = adapters[resolvedMode];
  if (!adapter) throw new Error('No hay un adaptador de almacenamiento local.');
  const queue = createSaveQueue(data => adapter.save(data), { fallbackError: SAVE_ERROR });
  return {
    mode: resolvedMode,
    requestedMode: mode,
    load: () => adapter.load(),
    save: data => queue.save(data),
    flush: () => queue.flush()
  };
}

export const workspaceStorage = createWorkspaceStorage();
