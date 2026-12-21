// Instancia única del espacio protegido para la aplicación web y móvil, con sus dependencias reales.
import { createProtectedSpace } from './protectedSpace';
import { createVaultStore } from './vaultStore';
import { createFileVault } from './fileVault';
import { createCommonFiles, clearRestoreSnapshots } from './commonFiles';
import { createAttemptThrottle } from '../crypto/vault';

export const WORKSPACE_KEY = 'tramo-web-workspace-v1';
const isWeb = () => typeof window !== 'undefined' && Boolean(window.nexo && window.nexo.isWeb);

// El almacenamiento de la aplicación registra aquí cómo esperar a que termine lo que se está guardando.
let flushProvider = async () => ({ ok: true });
export const setFlushProvider = provider => { flushProvider = provider; };
// Para reintentar un bloqueo pendiente: vuelve a ejecutar el guardado que falló. Sin proveedor propio usa el de flush.
let retryProvider = null;
export const setRetryProvider = provider => { retryProvider = provider; };

const store = createVaultStore();
export const protectedFiles = createFileVault({ plain: createCommonFiles(), store });
const plain = {
  exists: () => { try { return window.localStorage.getItem(WORKSPACE_KEY) !== null; } catch { return false; } },
  clear: () => window.localStorage.removeItem(WORKSPACE_KEY),
  clearExtras: () => clearRestoreSnapshots()
};

// Los intentos fallidos de contraseña se frenan de forma progresiva y el conteo sobrevive a recargar la página.
const attempts = (() => { try { return createAttemptThrottle({ storage: window.localStorage }); } catch { return createAttemptThrottle(); } })();
export const protectedSpace = createProtectedSpace({ store, plain, files: protectedFiles, flush: () => flushProvider(), retry: () => (retryProvider || flushProvider)(), throttle: attempts });

// Adaptador de almacenamiento que elige entre el local de siempre y el protegido según el estado.
export function createVaultAwareAdapter(local, space = protectedSpace, web = isWeb) {
  return {
    id: local.id,
    async load() {
      if (web()) await space.init();
      if (!web() || space.phase === 'plain' || space.phase === 'loading') return local.load();
      if (space.phase === 'error') return { data: null, error: space.error || 'No se pudieron leer los datos protegidos.', readOnly: true };
      return space.loadWorkspace();
    },
    async save(data) {
      if (!web() || space.phase === 'plain' || space.phase === 'loading') return local.save(data);
      return space.save(data);
    }
  };
}
