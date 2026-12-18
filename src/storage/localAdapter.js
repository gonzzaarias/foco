// Adaptador de almacenamiento local. Delega en el puente `window.nexo`:
// en el navegador lo implementa `webBridge.js` (localStorage) y en escritorio el preload.
// Acepta puentes sincrónicos o asincrónicos.
const UNAVAILABLE = 'El almacenamiento local no está disponible.';

export function createLocalAdapter(getBridge = () => window.nexo) {
  return {
    id: 'local',
    // Devuelve { data, error, readOnly }. Si no puede leer, lanza: quien llama decide cómo protegerse.
    async load() {
      const bridge = getBridge();
      if (!bridge || typeof bridge.readWorkspace !== 'function') throw new Error(UNAVAILABLE);
      const result = await bridge.readWorkspace();
      if (!result || typeof result !== 'object') throw new Error(UNAVAILABLE);
      return result;
    },
    // Devuelve { ok, error? }. Importante: la escritura se inicia de inmediato (sin esperar antes),
    // para que un cierre de pestaña no pierda el último cambio.
    async save(data) {
      const bridge = getBridge();
      if (!bridge || typeof bridge.saveWorkspace !== 'function') return { ok: false, error: UNAVAILABLE };
      const result = await bridge.saveWorkspace(data);
      return result && typeof result === 'object' ? result : { ok: false, error: UNAVAILABLE };
    }
  };
}
