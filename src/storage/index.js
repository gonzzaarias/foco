// Capa de almacenamiento del espacio de trabajo. La aplicación solo conoce esta interfaz:
//   load()  -> { data, error, readOnly }
//   save(d) -> { ok, error? }
//   flush() -> espera a que termine lo que se esté guardando
// Cada modalidad es un adaptador con { id, load(), save(data) }. Hoy existe el local;
// otros (por ejemplo una cuenta) se registran sin cambiar la aplicación.
import { createLocalAdapter } from './localAdapter';
import { createChangeTracker } from './changeTracker';
import { createSaveQueue } from './saveQueue';
import { createVaultAwareAdapter, setFlushProvider, setRetryProvider } from '../protection';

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

// `tracking` indica si se registran los cambios por registro (hoy, solo en la versión web y móvil).
export function createWorkspaceStorage({ adapters = { [DEFAULT_STORAGE_MODE]: createLocalAdapter() }, mode = readStorageMode(), tracking = () => false, tracker = createChangeTracker() } = {}) {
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
    tracking: () => Boolean(tracking()),
    // Fija la versión de referencia para detectar cambios (al cargar o tras restaurar una copia).
    rebase: workspace => { if (tracking()) tracker.rebase(workspace); },
    save: data => {
      let toSave = data;
      // Si el registro de cambios fallara, igual se guarda: nunca se pierde un guardado por esto.
      if (tracking()) { try { toSave = tracker.track(data); } catch { toSave = data; } }
      return queue.save(toSave);
    },
    flush: () => queue.flush(),
    retry: () => queue.retry()
  };
}

export const workspaceStorage = createWorkspaceStorage({
  adapters: { [DEFAULT_STORAGE_MODE]: createVaultAwareAdapter(createLocalAdapter()) },
  tracking: () => Boolean(window.nexo && window.nexo.isWeb)
});
setFlushProvider(() => workspaceStorage.flush());
setRetryProvider(() => workspaceStorage.retry());
