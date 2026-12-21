// Controlador del espacio protegido. Une la bóveda (claves), el almacén cifrado (IndexedDB), el reloj de bloqueo y
// el modelo de dominios. La aplicación solo habla con este módulo.
//
// Qué se guarda y cómo (decisión de diseño, ver la propuesta B2):
//  - Grupo GENERAL: JSON legible (prefijo "pj1."). La app debe seguir usándose mientras lo protegido está bloqueado,
//    así que este grupo no se cifra. Va en la MISMA transacción que el grupo protegido para que ambos queden siempre consistentes.
//  - Grupo PROTEGIDO: cifrado con AES-256-GCM con la clave protegida de la bóveda (contraseña o código de recuperación).
//
// Estados: loading → plain (sin bóveda) | locked | unlocked | pending-lock (quiere bloquear pero no pudo guardar) | error.
//
// Límite que no se puede resolver desde JavaScript: no hay forma de garantizar el borrado físico de la memoria.
// Al bloquear se sueltan las claves, las sesiones y las referencias a los datos protegidos, pero el recolector de basura
// decide cuándo se libera la memoria, y copias del sistema (suspensión, volcados) quedan fuera de nuestro alcance.
import { mergeWorkspace, normalizeCollections, protectedIds, splitWorkspace } from './domains';
import { createLockClock } from './lockClock';
import * as defaultVault from '../crypto/vault';
import { randomBytes, toBase64Url } from '../crypto/webCrypto';

export const GENERAL_PREFIX = 'pj1.';
export const PHASES = ['loading', 'plain', 'locked', 'unlocked', 'pending-lock', 'error'];

export class SpaceError extends Error {
  constructor(code, message, cause) { super(message); this.name = 'SpaceError'; this.code = code; this.cause = cause; }
}

const collectionsOfGeneral = text => { try { return normalizeCollections(parseGeneral(text)?.protection?.collections); } catch { return null; } };
const withoutToken = workspace => {
  if (!workspace || !workspace.protection || !('session' in workspace.protection)) return workspace;
  const { session: ignored, ...protection } = workspace.protection; void ignored;
  return { ...workspace, protection };
};
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const parseGeneral = text => {
  if (typeof text !== 'string' || !text.startsWith(GENERAL_PREFIX)) throw new SpaceError('corrupt', 'Los datos generales guardados no tienen el formato esperado.');
  try { return JSON.parse(text.slice(GENERAL_PREFIX.length)); } catch (error) { throw new SpaceError('corrupt', 'Los datos generales guardados están dañados.', error); }
};
const message = (error, fallback) => (error && typeof error.message === 'string' && error.message ? error.message : fallback);

export function createProtectedSpace({
  store, vault = defaultVault, plain, clock = createLockClock(), flush = async () => ({ ok: true }), retry = null,
  files = null, throttle = null, kdfIterations, minPasswordLength
} = {}) {
  if (!store) throw new Error('Falta el almacén cifrado.');
  const listeners = new Set();
  let phase = 'loading';
  let error = '';
  let recovered = false;
  let descriptor = null;
  let sessions = null;                 // { general, protected } mientras está desbloqueado
  let cache = { generation: 0, protectedSealed: null, collections: null }; // última generación confirmada, su grupo protegido tal cual y qué colecciones tenía
  let prepared = null;                 // activación preparada, todavía no guardada
  let initPromise = null;
  let chain = Promise.resolve();
  let pendingLockReason = '';
  let fileWarning = '';
  let workspaceProvider = () => null;
  // Marca que lleva en memoria un espacio COMPLETO (con lo protegido ya cargado). Sin ella, un guardado se trata como "solo lo general":
  // así una vista parcial (recién desbloqueado y todavía sin cargar lo protegido, o ya bloqueado) nunca puede pisar lo protegido con algo vacío.
  let token = null;
  let lockHandler = () => {};
  const newToken = () => toBase64Url(randomBytes(9));
  const queue = []; // cola en memoria de bloques de Pomodoro de tareas protegidas: solo identificadores opacos

  const emit = () => listeners.forEach(listener => { try { listener(); } catch { /* un oyente roto no afecta al resto */ } });
  const set = (next, nextError = '') => { phase = next; error = nextError; emit(); };
  const serial = action => { const run = chain.then(action, action); chain = run.catch(() => {}); return run; };
  const fileRecords = async () => { try { return files ? await files.listMeta() : []; } catch { return []; } };

  async function resolveInit() {
    try { descriptor = await store.readDescriptor(); }
    catch (cause) { if (cause.code === 'unavailable') { set('plain'); return; } throw cause; }
    if (!descriptor) { set('plain'); return; }
    let loaded;
    try { loaded = await store.load(); }
    catch (cause) { set('error', cause.code === 'inconsistent' ? 'Los datos protegidos no se pueden leer de forma segura. No se modificó nada.' : message(cause, 'No se pudieron leer los datos protegidos.')); return; }
    // Activación interrumpida: había una bóveda a medias. Lo original sigue intacto y es la fuente de verdad; se descarta lo parcial.
    if (!loaded || (loaded.migration && loaded.migration.done === false)) {
      await store.clear().catch(() => {});
      descriptor = null; set('plain'); return;
    }
    cache = { generation: loaded.generation, protectedSealed: loaded.protectedPart, collections: collectionsOfGeneral(loaded.general) };
    recovered = Boolean(loaded.recovered);
    // La activación se completó y verificó: si quedó una copia sin cifrar duplicada, ya no corresponde.
    try { if (plain && plain.exists()) plain.clear(); } catch { /* se reintenta en el próximo inicio */ }
    set('locked');
  }

  const space = {
    get phase() { return phase; },
    get error() { return error; },
    get recovered() { return recovered; },
    get fileWarning() { return fileWarning; },
    get clock() { return clock; },
    isActive: () => phase !== 'plain' && phase !== 'loading',
    // Quién conoce el espacio de trabajo en memoria (lo registra la aplicación): lo usan los métodos del puente web.
    setWorkspaceProvider(provider) { workspaceProvider = typeof provider === 'function' ? provider : () => null; },
    currentWorkspace: () => workspaceProvider(),
    // La sesión de la clave protegida, solo mientras está desbloqueado (para abrir y guardar adjuntos).
    fileSession: () => (sessions ? sessions.protected : null),
    sessionToken: () => token,
    // La aplicación registra qué hacer justo antes de pasar a "bloqueado": quitar de la pantalla todo lo protegido.
    setLockHandler(handler) { lockHandler = typeof handler === 'function' ? handler : () => {}; },
    isUnlocked: () => sessions !== null,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    init() { if (!initPromise) initPromise = resolveInit().catch(cause => { set('error', message(cause, 'No se pudo abrir el almacenamiento protegido.')); }); return initPromise; },

    // --- Lectura para la capa de almacenamiento ---
    async loadWorkspace() {
      const loaded = await store.load();
      if (!loaded) throw new SpaceError('empty', 'No hay datos guardados.');
      cache = { generation: loaded.generation, protectedSealed: loaded.protectedPart, collections: collectionsOfGeneral(loaded.general) };
      return { data: parseGeneral(loaded.general), error: '', readOnly: false, protectedLocked: sessions === null };
    },

    // --- Activación (dos pasos: preparar y confirmar) ---
    // Paso 1: crea las claves en memoria y devuelve el código de recuperación. Todavía no se guarda nada.
    async prepareActivation({ password }) {
      if (phase !== 'plain') throw new SpaceError('state', 'La protección ya está activa.');
      const options = { password, protectedDomain: true };
      if (kdfIterations) options.iterations = kdfIterations;
      if (minPasswordLength) options.minPasswordLength = minPasswordLength;
      const created = await vault.createVault(options);
      prepared = created;
      return { recoveryCode: created.recoveryCode };
    },
    discardActivation() { prepared = null; },
    // Paso 2 (cuando la persona confirmó que guardó el código): escribe, verifica y recién entonces retira lo anterior.
    async commitActivation(workspace) {
      return serial(async () => {
        if (!prepared) throw new SpaceError('state', 'Primero hay que preparar la activación.');
        const created = prepared;
        const collections = normalizeCollections(workspace?.protection?.collections);
        const records = await fileRecords();
        const { general, protectedPart } = splitWorkspace(workspace, collections, records);
        const protectedSealed = await created.protectedSession.sealWorkspace(protectedPart);
        const generalText = GENERAL_PREFIX + JSON.stringify(general);
        const fileIds = protectedIds(workspace, collections, records).files;
        try {
          await store.writeDescriptor(created.descriptor);
          await store.commit({ generation: 1, general: generalText, protectedPart: protectedSealed, migration: { from: 'plaintext', done: false } });
          // Verificación: se vuelve a leer, se descifra y se compara con lo que se quería guardar.
          const back = await store.load();
          if (!back || back.general !== generalText || back.protectedPart !== protectedSealed) throw new SpaceError('verify-failed', 'No se pudo verificar lo guardado.');
          const opened = await created.protectedSession.openWorkspace(back.protectedPart);
          if (!sameJson(opened, protectedPart) || !sameJson(parseGeneral(back.general), general)) throw new SpaceError('verify-failed', 'Lo guardado no coincide con lo original.');
          // Los archivos se copian y verifican ahora, pero los originales se conservan hasta que la migración quede confirmada.
          if (files) await files.reconcile({ protectedFileIds: fileIds, session: created.protectedSession, deleteOriginals: false });
          await store.setMigration({ from: 'plaintext', done: true });
        } catch (cause) {
          // Nada se perdió: la copia original no se tocó. Se descarta lo parcial.
          await store.clear().catch(() => {});
          prepared = created; // permite reintentar sin cambiar la contraseña ni el código
          throw cause instanceof SpaceError ? cause : new SpaceError('activation-failed', message(cause, 'No se pudo activar la protección. Tus datos siguen como estaban.'), cause);
        }
        descriptor = created.descriptor; sessions = { general: created.session, protected: created.protectedSession };
        cache = { generation: 1, protectedSealed, collections };
        prepared = null; token = newToken();
        try { if (plain) plain.clear(); } catch { /* quedó una copia duplicada: se retira en el próximo inicio */ }
        // También se descarta la copia para deshacer una restauración anterior: guardaba el espacio completo sin cifrar.
        try { if (plain && plain.clearExtras) await plain.clearExtras(); } catch { /* se reintenta en el próximo desbloqueo */ }
        fileWarning = '';
        if (files) { try { await files.reconcile({ protectedFileIds: fileIds, session: created.protectedSession }); } catch (cause) { fileWarning = message(cause, 'Algunos archivos todavía no se pudieron proteger.'); } }
        clock.start(); set('unlocked');
        return { ok: true, warning: fileWarning, token };
      });
    },

    // --- Desbloqueo ---
    async unlock({ password, recoveryCode }) {
      if (phase === 'unlocked' || phase === 'pending-lock') return { ok: true, protectedPart: await this.readProtected() };
      if (phase !== 'locked') throw new SpaceError('state', 'No hay nada para desbloquear.');
      const opened = await vault.unlockDomains(descriptor, recoveryCode ? { recoveryCode } : { password }, { throttle });
      if (!opened.protected) throw new SpaceError('invalid-vault', 'La bóveda no tiene un grupo protegido.');
      const loaded = await store.load();
      let protectedPart;
      try { protectedPart = await opened.protected.openWorkspace(loaded.protectedPart); }
      catch (cause) { opened.protected.lock(); opened.general.lock(); throw new SpaceError('corrupt', 'Los datos protegidos están dañados o no coinciden con la clave.', cause); }
      sessions = opened;
      cache = { generation: loaded.generation, protectedSealed: loaded.protectedPart, collections: collectionsOfGeneral(loaded.general) };
      clock.start(); token = newToken();
      fileWarning = '';
      if (files) {
        // Termina cualquier movimiento de archivos que haya quedado a medias (idempotente).
        try {
          const merged = mergeWorkspace(parseGeneral(loaded.general), protectedPart).workspace;
          const collections = normalizeCollections(merged?.protection?.collections);
          await files.reconcile({ protectedFileIds: protectedIds(merged, collections, await fileRecords()).files, session: opened.protected });
        } catch (cause) { fileWarning = message(cause, 'Algunos archivos todavía no se pudieron ordenar.'); }
      }
      set('unlocked');
      return { ok: true, protectedPart };
    },
    async readProtected() {
      if (!sessions) throw new SpaceError('locked', 'El contenido protegido está bloqueado.');
      const loaded = await store.load();
      return sessions.protected.openWorkspace(loaded.protectedPart);
    },
    // Cambia la contraseña y guarda la bóveda con una sola escritura; los datos cifrados no se tocan.
    async changePassword(currentPassword, newPassword) {
      const next = await vault.changePassword(descriptor, currentPassword, newPassword, { throttle, ...(kdfIterations ? { iterations: kdfIterations } : {}) });
      await store.writeDescriptor(next); descriptor = next; return { ok: true };
    },
    // «Olvidé mi contraseña»: el código de recuperación fija una contraseña nueva, se verifica y se desbloquea con ella.
    // El descriptor solo se guarda después de comprobar que la contraseña nueva abre la bóveda. El código sigue vigente.
    async resetAndUnlock(code, newPassword) {
      if (phase !== 'locked') throw new SpaceError('state', 'No hay nada para desbloquear.');
      const result = await vault.resetPasswordWithRecoveryCode(descriptor, code, newPassword, { throttle, ...(kdfIterations ? { iterations: kdfIterations } : {}), ...(minPasswordLength ? { minPasswordLength } : {}) });
      await store.writeDescriptor(result.descriptor); descriptor = result.descriptor;
      return this.unlock({ password: newPassword });
    },
    async resetPasswordWithRecoveryCode(code, newPassword) {
      const result = await vault.resetPasswordWithRecoveryCode(descriptor, code, newPassword, { throttle, ...(kdfIterations ? { iterations: kdfIterations } : {}) });
      await store.writeDescriptor(result.descriptor); descriptor = result.descriptor; return { ok: true };
    },
    async regenerateRecoveryCode(password) {
      const result = await vault.regenerateRecoveryCode(descriptor, password, { throttle });
      await store.writeDescriptor(result.descriptor); descriptor = result.descriptor; return { ok: true, recoveryCode: result.recoveryCode };
    },

    // --- Guardado ---
    // Desbloqueado: guarda los dos grupos. Bloqueado: guarda solo lo general y deja el grupo protegido tal cual estaba.
    save(workspace) {
      return serial(async () => {
        if (phase === 'plain' || phase === 'loading' || phase === 'error') return { ok: false, error: 'La protección no está lista para guardar.' };
        try {
          const collections = normalizeCollections(workspace?.protection?.collections);
          let generalText; let protectedSealed;
          const complete = Boolean(sessions) && token !== null && workspace?.protection?.session === token;
          if (complete) {
            const { session: ignored, ...protection } = workspace.protection; void ignored; // la marca vive solo en memoria
            const records = await fileRecords();
            const { general, protectedPart } = splitWorkspace({ ...workspace, protection }, collections, records);
            generalText = GENERAL_PREFIX + JSON.stringify(general);
            protectedSealed = await sessions.protected.sealWorkspace(protectedPart);
          } else {
            // Bloqueado: la vista no debe tener datos protegidos. Si los tuviera, no se escribe nada (se evita una filtración).
            const marks = protectedIds(workspace, collections, []);
            const stray = Object.entries(marks).some(([field, ids]) => field !== 'files' && ids.size > 0);
            if (stray) return { ok: false, error: 'Se detectó contenido protegido sin desbloquear. No se guardó para no exponerlo.' };
            generalText = GENERAL_PREFIX + JSON.stringify(withoutToken(workspace));
            protectedSealed = cache.protectedSealed;
          }
          const generation = cache.generation + 1;
          // Si ahora se protege algo que antes no lo estaba, la copia anterior (legible) se descarta en la misma escritura.
          const tightened = !cache.collections || collections.some(name => !cache.collections.includes(name));
          await store.commit({ generation, general: generalText, protectedPart: protectedSealed, dropPrevious: tightened });
          cache = { generation, protectedSealed, collections };
          if (complete && files) {
            const records = await fileRecords();
            try { await files.reconcile({ protectedFileIds: protectedIds(workspace, collections, records).files, session: sessions.protected }); fileWarning = ''; }
            catch (cause) { fileWarning = message(cause, 'Algunos archivos todavía no se pudieron ordenar.'); }
          }
          return { ok: true };
        } catch (cause) { return { ok: false, error: message(cause, 'No se pudieron guardar los datos.') }; }
      });
    },

    // --- Bloqueo ---
    // Cubre de inmediato, intenta guardar lo pendiente y recién entonces suelta las claves. Si no se pudo guardar,
    // queda en "bloqueo pendiente" sin descartar nada: se reintenta o se descarta solo por decisión explícita.
    async lock(reason = 'manual', { retrying = false } = {}) {
      if (!sessions) return { locked: true };
      pendingLockReason = reason;
      set('pending-lock');
      let result;
      try { result = await (retrying && retry ? retry() : flush()); } catch { result = { ok: false, error: 'No se pudo guardar lo pendiente.' }; }
      if (result && result.ok === false) { set('pending-lock', result.error || 'No se pudieron guardar los últimos cambios.'); return { locked: false, pending: true, error: error }; }
      return this.finishLock();
    },
    // Reintentar vuelve a ejecutar el guardado que falló (no solo lee su resultado anterior) y conserva lo pendiente.
    retryLock() { return this.lock(pendingLockReason || 'manual', { retrying: true }); },
    // Bloqueo explícito descartando lo que no se pudo guardar (decisión de la persona).
    discardAndLock() { return this.finishLock(); },
    finishLock() {
      if (sessions) { try { sessions.protected.lock(); sessions.general.lock(); } catch { /* ya estaba cerrado */ } }
      sessions = null; token = null;
      try { lockHandler(); } catch { /* la pantalla se limpia igual con el cambio de estado */ }
      // La cola de Pomodoro sobrevive al bloqueo: solo guarda identificadores opacos y se pierde si se cierra la app.
      set('locked');
      return { locked: true };
    },

    // Qué ve la aplicación al bloquear: solo lo general, sin nada protegido.
    lockedView(workspace) {
      const collections = normalizeCollections(workspace?.protection?.collections);
      return withoutToken(mergeWorkspace(splitWorkspace(workspace, collections, []).general, null).workspace);
    },
    // Suma lo protegido a lo que ya hay en pantalla y marca el espacio como completo.
    mergeUnlocked(current, protectedPart) {
      const merged = mergeWorkspace(current, protectedPart).workspace;
      return token ? { ...merged, protection: { ...(merged.protection || {}), session: token } } : merged;
    },
    pendingLockReason: () => pendingLockReason,

    // --- Cola de Pomodoro: bloques de tareas protegidas completados mientras estaba bloqueado (solo en memoria) ---
    queuePomodoro(entry) {
      if (!entry || typeof entry.taskId !== 'string') return false;
      queue.push({ taskId: entry.taskId, minutes: Number(entry.minutes) || 0, at: entry.at || new Date().toISOString() });
      return true;
    },
    drainPomodoro() { return queue.splice(0, queue.length); },
    pomodoroQueueSize: () => queue.length
  };
  return space;
}
