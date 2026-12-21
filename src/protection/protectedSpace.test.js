/** @jest-environment node */
import { createProtectedSpace } from './protectedSpace';
import { createVaultStore } from './vaultStore';
import { createLockClock } from './lockClock';
import { createFileVault } from './fileVault';
import { useCrypto } from '../crypto/webCrypto';
import * as realVault from '../crypto/vault';

const idb = require('./testIdb');
const { webcrypto } = require('crypto');
const { TextEncoder: NodeEncoder } = require('util');
beforeAll(() => { useCrypto(webcrypto); if (typeof globalThis.TextEncoder === 'undefined') globalThis.TextEncoder = NodeEncoder; });
afterAll(() => useCrypto(null));

const PASSWORD = 'una contraseña larga';
const CANARY = { project: 'CANARIO-PROYECTO-7Q', task: 'CANARIO-TAREA-9X', idea: 'CANARIO-IDEA-3K', video: 'CANARIO-VIDEO-5M', learning: 'CANARIO-APRENDIZAJE-2Z', general: 'TAREA-GENERAL-VISIBLE' };

const workspace = (collections = ['projects']) => ({
  name: 'Ana', schemaVersion: 1, protection: { collections },
  projects: [{ id: 'p1', name: CANARY.project, notesList: [{ id: 'n1', title: 'x', content: CANARY.project }], links: [] }],
  tasks: [{ id: 't1', title: CANARY.task, projectId: 'p1', done: false }, { id: 't2', title: CANARY.general, done: false }],
  focusBlocks: [], ideas: [{ id: 'i1', text: CANARY.idea }], videos: [{ id: 'v1', title: CANARY.video, url: 'https://x.test' }], videoFolders: [],
  learningEntries: [{ id: 'a1', text: CANARY.learning }], goals: [], deleted: []
});

function memoryPlain(initial) {
  let data = initial ? JSON.stringify(initial) : null;
  return { extrasCleared: 0, clearExtras() { this.extrasCleared += 1; }, exists: () => data !== null, read: () => (data ? JSON.parse(data) : null), write: value => { data = JSON.stringify(value); }, clear: () => { data = null; }, raw: () => data };
}
async function rawDump(factory) {
  return new Promise((resolve, reject) => {
    const request = factory.open('tramo-web-vault', 1);
    request.onsuccess = () => {
      const db = request.result; const out = [];
      const tx = db.transaction(['meta', 'partitions'], 'readonly');
      for (const name of ['meta', 'partitions']) { const all = tx.objectStore(name).getAll(); all.onsuccess = () => out.push(...all.result); }
      tx.oncomplete = () => { db.close(); resolve(JSON.stringify(out)); };
      tx.onerror = () => reject(tx.error);
    };
    request.onerror = () => reject(request.error);
  });
}
function setup({ initial = workspace(), flush, files = null, time = { t: 1000000 } } = {}) {
  const factory = idb.newFactory();
  const plain = memoryPlain(initial);
  const store = createVaultStore({ indexedDB: factory });
  const clock = createLockClock({ now: () => time.t, inactivityMs: 60000, graceMs: 120000 });
  const space = createProtectedSpace({ store, plain, clock, kdfIterations: 1000, flush, files });
  return { factory, plain, store, clock, space, time, restart: () => createProtectedSpace({ store: createVaultStore({ indexedDB: factory }), plain, clock: createLockClock({ now: () => time.t }), kdfIterations: 1000, flush, files }) };
}
// Espacio completo (lo protegido ya cargado): lleva la marca de la sesión actual, como lo arma la aplicación al desbloquear.
const full = (space, ws) => ({ ...ws, protection: { ...ws.protection, session: space.sessionToken() } });
const activate = async (ctx, data = workspace()) => {
  await ctx.space.init();
  const { recoveryCode } = await ctx.space.prepareActivation({ password: PASSWORD });
  await ctx.space.commitActivation(data);
  return recoveryCode;
};

describe('activación', () => {
  test('sin bóveda arranca en "plain"', async () => {
    const ctx = setup(); await ctx.space.init();
    expect(ctx.space.phase).toBe('plain'); expect(ctx.space.isActive()).toBe(false);
  });
  test('prepara, confirma y deja el espacio desbloqueado; retira la copia sin cifrar solo al final', async () => {
    const ctx = setup(); await ctx.space.init();
    const { recoveryCode } = await ctx.space.prepareActivation({ password: PASSWORD });
    expect(recoveryCode.length).toBeGreaterThan(20);
    expect(ctx.plain.exists()).toBe(true);           // preparar no toca nada
    expect(await ctx.store.readDescriptor()).toBeNull();
    await ctx.space.commitActivation(workspace());
    expect(ctx.space.phase).toBe('unlocked');
    expect(ctx.plain.exists()).toBe(false);
  });
  test('en el almacenamiento crudo lo protegido no aparece legible y lo general sí', async () => {
    const ctx = setup(); await activate(ctx);
    const raw = await rawDump(ctx.factory);
    for (const secret of [CANARY.project, CANARY.task, 'Tesis']) expect(raw).not.toContain(secret);
    expect(raw).toContain(CANARY.general);
    expect(raw).toContain(CANARY.idea); // Ideas no estaba protegida en esta selección
  });
  test('si algo falla al escribir, los datos originales quedan intactos y se puede reintentar', async () => {
    const ctx = setup(); await ctx.space.init();
    await ctx.space.prepareActivation({ password: PASSWORD });
    const real = ctx.store.commit; ctx.store.commit = async () => { throw new Error('sin espacio'); };
    await expect(ctx.space.commitActivation(workspace())).rejects.toMatchObject({ code: 'activation-failed' });
    expect(ctx.plain.exists()).toBe(true);
    expect(await ctx.store.readDescriptor()).toBeNull();
    ctx.store.commit = real;
    await ctx.space.commitActivation(workspace());
    expect(ctx.space.phase).toBe('unlocked'); expect(ctx.plain.exists()).toBe(false);
  });
  test('no se puede confirmar sin preparar ni activar dos veces', async () => {
    const ctx = setup(); await ctx.space.init();
    await expect(ctx.space.commitActivation(workspace())).rejects.toMatchObject({ code: 'state' });
    await activate(ctx);
    await expect(ctx.space.prepareActivation({ password: PASSWORD })).rejects.toMatchObject({ code: 'state' });
  });
  test('contraseña demasiado corta: se rechaza antes de crear nada', async () => {
    const ctx = setup(); await ctx.space.init();
    await expect(ctx.space.prepareActivation({ password: 'corta' })).rejects.toMatchObject({ code: 'weak-password' });
    expect(ctx.plain.exists()).toBe(true);
  });
});

describe('reinicio, bloqueo y desbloqueo', () => {
  test('tras reiniciar queda bloqueado y la contraseña recupera todo', async () => {
    const ctx = setup(); await activate(ctx);
    const again = ctx.restart(); await again.init();
    expect(again.phase).toBe('locked');
    const general = await again.loadWorkspace();
    expect(general.data.tasks.map(t => t.title)).toEqual([CANARY.general]);
    expect(general.protectedLocked).toBe(true);
    const { protectedPart } = await again.unlock({ password: PASSWORD });
    expect(again.mergeUnlocked(general.data, protectedPart).projects[0].name).toBe(CANARY.project);
    expect(again.mergeUnlocked(general.data, protectedPart).tasks).toHaveLength(2);
  });
  test('contraseña incorrecta no desbloquea; el código de recuperación sí', async () => {
    const ctx = setup(); const code = await activate(ctx);
    const again = ctx.restart(); await again.init();
    await expect(again.unlock({ password: 'otra contraseña' })).rejects.toMatchObject({ code: 'invalid-password' });
    expect(again.phase).toBe('locked'); expect(again.isUnlocked()).toBe(false);
    await expect(again.unlock({ recoveryCode: 'x'.repeat(32) })).rejects.toMatchObject({ code: 'invalid-recovery-code' });
    await again.unlock({ recoveryCode: code });
    expect(again.phase).toBe('unlocked');
  });
  test('bloquear suelta las claves y la vista bloqueada no contiene nada protegido', async () => {
    const ctx = setup(); await activate(ctx);
    const result = await ctx.space.lock('manual');
    expect(result).toEqual({ locked: true });
    expect(ctx.space.phase).toBe('locked'); expect(ctx.space.isUnlocked()).toBe(false);
    const view = ctx.space.lockedView(workspace());
    const text = JSON.stringify(view);
    for (const secret of [CANARY.project, CANARY.task]) expect(text).not.toContain(secret);
    expect(text).toContain(CANARY.general);
    await expect(ctx.space.readProtected()).rejects.toMatchObject({ code: 'locked' });
  });
  test('guardar mientras está bloqueado escribe solo lo general y conserva intacto lo protegido', async () => {
    const ctx = setup(); await activate(ctx);
    await ctx.space.lock();
    const view = ctx.space.lockedView(workspace());
    view.tasks.push({ id: 't9', title: 'nueva tarea mientras estaba bloqueado', done: false });
    expect(await ctx.space.save(view)).toEqual({ ok: true });
    const again = ctx.restart(); await again.init();
    const general = await again.loadWorkspace();
    expect(general.data.tasks.map(t => t.id)).toEqual(['t2', 't9']);
    const { protectedPart } = await again.unlock({ password: PASSWORD });
    const merged = again.mergeUnlocked(general.data, protectedPart);
    expect(merged.projects[0].name).toBe(CANARY.project);          // lo protegido sigue ahí
    expect(merged.tasks.map(t => t.id).sort()).toEqual(['t1', 't2', 't9']);
  });
  test('si una vista bloqueada trajera contenido protegido no se guarda (evita filtrarlo)', async () => {
    const ctx = setup(); await activate(ctx); await ctx.space.lock();
    const result = await ctx.space.save(workspace());
    expect(result.ok).toBe(false);
    expect(await rawDump(ctx.factory)).not.toContain(CANARY.task);
  });
  test('desbloquear dos veces es inofensivo', async () => {
    const ctx = setup(); await activate(ctx);
    const part = await ctx.space.unlock({ password: PASSWORD });
    expect(part.ok).toBe(true);
  });
});

describe('guardar desbloqueado y cambiar colecciones', () => {
  test('cada guardado nuevo avanza la generación y se recupera', async () => {
    const ctx = setup(); await activate(ctx);
    const data = workspace(); data.tasks.push({ id: 't3', title: 'otra tarea protegida', projectId: 'p1', done: false });
    expect((await ctx.space.save(full(ctx.space, data))).ok).toBe(true);
    const again = ctx.restart(); await again.init();
    const general = await again.loadWorkspace(); const { protectedPart } = await again.unlock({ password: PASSWORD });
    expect(again.mergeUnlocked(general.data, protectedPart).tasks.map(t => t.id).sort()).toEqual(['t1', 't2', 't3']);
  });
  test('activar Ideas mueve esos datos a lo cifrado sin perderlos; desactivar los devuelve', async () => {
    const ctx = setup(); await activate(ctx);
    await ctx.space.save(full(ctx.space, workspace(['projects', 'ideas'])));
    let raw = await rawDump(ctx.factory);
    expect(raw).not.toContain(CANARY.idea);
    const again = ctx.restart(); await again.init();
    let general = await again.loadWorkspace(); let { protectedPart } = await again.unlock({ password: PASSWORD });
    expect(again.mergeUnlocked(general.data, protectedPart).ideas[0].text).toBe(CANARY.idea);
    await again.save(full(again, workspace(['projects'])));
    raw = await rawDump(ctx.factory);
    expect(raw).toContain(CANARY.idea);                       // volvió a lo general
    const third = ctx.restart(); await third.init();
    general = await third.loadWorkspace(); ({ protectedPart } = await third.unlock({ password: PASSWORD }));
    const merged = third.mergeUnlocked(general.data, protectedPart);
    expect(merged.ideas).toHaveLength(1); expect(merged.projects).toHaveLength(1);
  });
  test('un guardado que falla (sin espacio) no avanza la generación y el siguiente funciona', async () => {
    const ctx = setup(); await activate(ctx);
    const real = ctx.store.commit; ctx.store.commit = async () => { const e = new Error('cuota'); e.code = 'quota'; throw e; };
    const failed = await ctx.space.save(full(ctx.space, workspace()));
    expect(failed.ok).toBe(false);
    ctx.store.commit = real;
    expect((await ctx.space.save(full(ctx.space, workspace()))).ok).toBe(true);
    const again = ctx.restart(); await again.init();
    expect((await again.loadWorkspace()).data.tasks.map(t => t.id)).toEqual(['t2']);
  });
  test('guardados simultáneos se ordenan sin pisarse', async () => {
    const ctx = setup(); await activate(ctx);
    const a = full(ctx.space, workspace()); a.name = 'A'; const b = full(ctx.space, workspace()); b.name = 'B';
    const [ra, rb] = await Promise.all([ctx.space.save(a), ctx.space.save(b)]);
    expect(ra.ok && rb.ok).toBe(true);
    const again = ctx.restart(); await again.init();
    expect((await again.loadWorkspace()).data.name).toBe('B');
  });
});

describe('bloqueo con cambios pendientes', () => {
  test('si no se puede guardar queda "bloqueo pendiente" con las claves intactas y nada descartado', async () => {
    let ok = false;
    const ctx = setup({ flush: async () => (ok ? { ok: true } : { ok: false, error: 'No se pudo guardar.' }) });
    await activate(ctx);
    const result = await ctx.space.lock('inactivity');
    expect(result).toMatchObject({ locked: false, pending: true });
    expect(ctx.space.phase).toBe('pending-lock'); expect(ctx.space.isUnlocked()).toBe(true);
    expect(ctx.space.error).toBe('No se pudo guardar.');
    ok = true;
    expect(await ctx.space.retryLock()).toEqual({ locked: true });
    expect(ctx.space.phase).toBe('locked');
  });
  test('descartar y bloquear solo ocurre por decisión explícita', async () => {
    const ctx = setup({ flush: async () => ({ ok: false, error: 'falla' }) });
    await activate(ctx);
    await ctx.space.lock();
    expect(ctx.space.phase).toBe('pending-lock');
    expect(ctx.space.discardAndLock()).toEqual({ locked: true });
    expect(ctx.space.phase).toBe('locked'); expect(ctx.space.isUnlocked()).toBe(false);
  });
  test('durante el bloqueo pendiente se puede seguir intentando guardar', async () => {
    const ctx = setup({ flush: async () => ({ ok: false, error: 'falla' }) });
    await activate(ctx); await ctx.space.lock();
    expect((await ctx.space.save(full(ctx.space, workspace()))).ok).toBe(true);
  });
  test('si el guardado pendiente lanza una excepción también queda pendiente', async () => {
    const ctx = setup({ flush: async () => { throw new Error('boom'); } });
    await activate(ctx);
    expect((await ctx.space.lock()).pending).toBe(true);
  });
});

describe('cierres inesperados e interrupciones', () => {
  test('activación interrumpida antes de terminar: se descarta lo parcial y lo original manda', async () => {
    const ctx = setup(); await ctx.space.init();
    const { descriptor, session, protectedSession } = await require('../crypto/vault').createVault({ password: PASSWORD, iterations: 1000, protectedDomain: true });
    await ctx.store.writeDescriptor(descriptor);
    await ctx.store.commit({ generation: 1, general: 'pj1.{}', protectedPart: await protectedSession.sealWorkspace({}), migration: { from: 'plaintext', done: false } });
    void session;
    const again = ctx.restart(); await again.init();
    expect(again.phase).toBe('plain');
    expect(ctx.plain.exists()).toBe(true);
    expect(await ctx.store.readDescriptor()).toBeNull();
  });
  test('activación verificada pero con la copia sin cifrar sin retirar: el próximo inicio la retira', async () => {
    const ctx = setup(); await activate(ctx);
    ctx.plain.write(workspace());                      // simula que el retiro quedó a medias
    const again = ctx.restart(); await again.init();
    expect(again.phase).toBe('locked'); expect(ctx.plain.exists()).toBe(false);
  });
  test('descriptor sin confirmación (cierre entre las dos escrituras): vuelve a plain sin tocar lo original', async () => {
    const ctx = setup(); await ctx.space.init();
    const { descriptor } = await require('../crypto/vault').createVault({ password: PASSWORD, iterations: 1000, protectedDomain: true });
    await ctx.store.writeDescriptor(descriptor);
    const again = ctx.restart(); await again.init();
    expect(again.phase).toBe('plain'); expect(ctx.plain.exists()).toBe(true);
  });
  test('datos inconsistentes: queda en "error" sin modificar ni inventar nada', async () => {
    const ctx = setup(); await activate(ctx);
    await new Promise((resolve, reject) => {
      const request = ctx.factory.open('tramo-web-vault', 1);
      request.onsuccess = () => { const db = request.result; const tx = db.transaction(['partitions'], 'readwrite'); tx.objectStore('partitions').put({ id: 'general', generation: 9, sealed: 'x' }); tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
    });
    const again = ctx.restart(); await again.init();
    expect(again.phase).toBe('error');
    expect((await again.save(workspace())).ok).toBe(false);
  });
  test('sin IndexedDB disponible la app sigue en modo normal', async () => {
    const space = createProtectedSpace({ store: createVaultStore({ indexedDB: null }), plain: memoryPlain(workspace()), kdfIterations: 1000 });
    await space.init(); expect(space.phase).toBe('plain');
  });
});

describe('Pomodoro en memoria', () => {
  test('la cola guarda solo identificadores opacos y se vacía al leerla', async () => {
    const ctx = setup(); await activate(ctx);
    expect(ctx.space.queuePomodoro({ taskId: 't1', minutes: 25 })).toBe(true);
    expect(ctx.space.queuePomodoro({ taskId: 12 })).toBe(false);
    expect(ctx.space.queuePomodoro(null)).toBe(false);
    await ctx.space.lock();
    expect(ctx.space.pomodoroQueueSize()).toBe(1);          // sobrevive al bloqueo
    const drained = ctx.space.drainPomodoro();
    expect(drained).toEqual([expect.objectContaining({ taskId: 't1', minutes: 25 })]);
    expect(JSON.stringify(drained)).not.toContain(CANARY.task);
    expect(ctx.space.pomodoroQueueSize()).toBe(0);
  });
  test('la cola nunca llega al almacenamiento', async () => {
    const ctx = setup(); await activate(ctx);
    ctx.space.queuePomodoro({ taskId: 't1', minutes: 25 });
    await ctx.space.save(full(ctx.space, workspace()));
    const raw = await rawDump(ctx.factory);
    expect(raw).not.toContain('"minutes"');
  });
});

describe('cambio de contraseña y recuperación', () => {
  test('cambiar la contraseña conserva los datos; la anterior deja de servir', async () => {
    const ctx = setup(); await activate(ctx);
    await ctx.space.changePassword(PASSWORD, 'contraseña nueva 99');
    const again = ctx.restart(); await again.init();
    await expect(again.unlock({ password: PASSWORD })).rejects.toMatchObject({ code: 'invalid-password' });
    const { protectedPart } = await again.unlock({ password: 'contraseña nueva 99' });
    expect(protectedPart.projects[0].name).toBe(CANARY.project);
  });
  test('"olvidé mi contraseña": el código fija una nueva y todo se conserva', async () => {
    const ctx = setup(); const code = await activate(ctx);
    const again = ctx.restart(); await again.init();
    await again.resetPasswordWithRecoveryCode(code, 'otra contraseña 77');
    const third = ctx.restart(); await third.init();
    const { protectedPart } = await third.unlock({ password: 'otra contraseña 77' });
    expect(protectedPart.tasks[0].title).toBe(CANARY.task);
  });
});

describe('adjuntos y copia de deshacer', () => {
  const row = (id, projectId, name, text) => ({ id, projectId, name, size: text.length, bytes: new TextEncoder().encode(text).buffer });
  const setupFiles = rows => {
    const ctx = setup();
    const map = new Map(rows.map(r => [r.id, r]));
    const plainFiles = { map, getAll: async () => [...map.values()].map(r => ({ ...r })), get: async id => (map.has(id) ? { ...map.get(id) } : undefined), put: async r => { map.set(r.id, { ...r }); }, delete: async id => { map.delete(id); } };
    const vault = createFileVault({ plain: plainFiles, store: ctx.store });
    ctx.space = createProtectedSpace({ store: ctx.store, plain: ctx.plain, clock: ctx.clock, kdfIterations: 1000, files: vault });
    return { ctx, plainFiles, vault };
  };
  test('al activar, los archivos de proyectos protegidos se cifran y se retiran los originales', async () => {
    const { ctx, plainFiles } = setupFiles([row('f1', 'p1', 'CANARIO-ARCHIVO.pdf', 'CANARIO-CONTENIDO')]);
    await activate(ctx);
    expect(ctx.space.fileWarning).toBe('');
    expect(plainFiles.map.size).toBe(0);
    expect(await rawDump(ctx.factory)).not.toContain('CANARIO-ARCHIVO');
    expect((await ctx.store.getFile('f1')).name.startsWith('tw1.')).toBe(true);
  });
  test('los originales se conservan hasta que la migración queda confirmada', async () => {
    const { ctx, plainFiles } = setupFiles([row('f1', 'p1', 'a.txt', 'datos')]);
    await ctx.space.init(); await ctx.space.prepareActivation({ password: PASSWORD });
    const real = ctx.store.setMigration; ctx.store.setMigration = async () => { throw new Error('se cortó antes de confirmar'); };
    await expect(ctx.space.commitActivation(workspace())).rejects.toMatchObject({ code: 'activation-failed' });
    ctx.store.setMigration = real;
    expect(plainFiles.map.has('f1')).toBe(true);
    expect(await ctx.store.listFiles()).toEqual([]);
    expect(ctx.plain.exists()).toBe(true);
  });
  test('activar descarta la copia para deshacer una restauración (tenía el espacio completo sin cifrar)', async () => {
    const { ctx } = setupFiles([]); await activate(ctx);
    expect(ctx.plain.extrasCleared).toBe(1);
  });
  test('quitar la protección de Proyectos devuelve los archivos a su lugar al guardar', async () => {
    const { ctx, plainFiles } = setupFiles([row('f1', 'p1', 'a.txt', 'datos')]);
    await activate(ctx);
    await ctx.space.save(full(ctx.space, workspace([])));
    expect(plainFiles.map.get('f1').name).toBe('a.txt');
    expect(await ctx.store.getFile('f1')).toBeNull();
  });
  test('si algo queda sin ordenar se informa con una advertencia y se reintenta al desbloquear', async () => {
    const { ctx, plainFiles, vault } = setupFiles([row('f1', 'p1', 'a.txt', 'datos')]);
    await activate(ctx);
    plainFiles.map.set('f2', row('f2', 'p1', 'nuevo.txt', 'sin proteger'));
    const real = vault.reconcile; vault.reconcile = async () => { throw new Error('no se pudo'); };
    await ctx.space.save(full(ctx.space, workspace()));
    expect(ctx.space.fileWarning).not.toBe('');
    vault.reconcile = real;
    await ctx.space.lock(); await ctx.space.unlock({ password: PASSWORD });
    expect(ctx.space.fileWarning).toBe(''); expect(plainFiles.map.has('f2')).toBe(false);
  });
});

describe('marca de espacio completo (evita pisar lo protegido con una vista parcial)', () => {
  test('recién desbloqueado, un guardado de la vista parcial conserva lo protegido', async () => {
    const ctx = setup(); await activate(ctx); await ctx.space.lock();
    const view = ctx.space.lockedView(workspace());
    await ctx.space.unlock({ password: PASSWORD });           // todavía NO se mezcló lo protegido en pantalla
    view.name = 'cambió mientras se desbloqueaba';
    expect((await ctx.space.save(view)).ok).toBe(true);        // guardado "parcial": no toca lo protegido
    const again = ctx.restart(); await again.init();
    const general = await again.loadWorkspace(); const { protectedPart } = await again.unlock({ password: PASSWORD });
    expect(general.data.name).toBe('cambió mientras se desbloqueaba');
    expect(protectedPart.projects[0].name).toBe(CANARY.project);
    expect(protectedPart.tasks[0].title).toBe(CANARY.task);
  });
  test('al mezclar lo protegido el espacio queda marcado como completo y se guarda entero', async () => {
    const ctx = setup(); await activate(ctx); await ctx.space.lock();
    const view = ctx.space.lockedView(workspace());
    const { protectedPart } = await ctx.space.unlock({ password: PASSWORD });
    const merged = ctx.space.mergeUnlocked(view, protectedPart);
    expect(merged.protection.session).toBe(ctx.space.sessionToken());
    merged.projects[0].name = 'Tesis renombrada';
    expect((await ctx.space.save(merged)).ok).toBe(true);
    const again = ctx.restart(); await again.init();
    const raw = await rawDump(ctx.factory);
    expect(raw).not.toContain('"session"');                    // la marca nunca se guarda
    const general = await again.loadWorkspace(); const part = (await again.unlock({ password: PASSWORD })).protectedPart;
    expect(part.projects[0].name).toBe('Tesis renombrada');
    expect(general.data.protection.session).toBeUndefined();
  });
  test('una marca vieja no sirve después de bloquear ni de volver a desbloquear', async () => {
    const ctx = setup(); await activate(ctx);
    const stale = { ...workspace(), protection: { collections: ['projects'], session: ctx.space.sessionToken() } };
    await ctx.space.lock();
    expect((await ctx.space.save(stale)).ok).toBe(false);      // bloqueado: contenido protegido en pantalla, no se guarda
    await ctx.space.unlock({ password: PASSWORD });
    stale.projects = []; stale.tasks = [];                     // vista parcial con la marca anterior
    expect((await ctx.space.save(stale)).ok).toBe(true);
    const again = ctx.restart(); await again.init();
    expect((await again.unlock({ password: PASSWORD })).protectedPart.projects[0].name).toBe(CANARY.project); // sigue intacto
  });
  test('el aviso de bloqueo corre con las claves ya sueltas y antes de anunciar "bloqueado"', async () => {
    const ctx = setup(); await activate(ctx);
    const seen = [];
    ctx.space.setLockHandler(() => seen.push({ unlocked: ctx.space.isUnlocked(), phase: ctx.space.phase, token: ctx.space.sessionToken() }));
    await ctx.space.lock();
    expect(seen).toEqual([{ unlocked: false, phase: 'pending-lock', token: null }]);
    expect(ctx.space.phase).toBe('locked');
  });
  test('lockedView quita la marca', async () => {
    const ctx = setup(); await activate(ctx);
    const full = { ...workspace(), protection: { collections: ['projects'], session: ctx.space.sessionToken() } };
    expect(ctx.space.lockedView(full).protection).toEqual({ collections: ['projects'] });
  });
});

describe('«Olvidé mi contraseña» y confirmación al cambiarla', () => {
  const NEW = 'otra contraseña 77';
  const wrongCode = code => code.slice(0, -1) + (code.slice(-1) === 'A' ? 'B' : 'A');

  test('restablecer con el código verifica la contraseña nueva, desbloquea y conserva el código vigente', async () => {
    const ctx = setup(); const code = await activate(ctx);
    const again = ctx.restart(); await again.init();
    expect(again.phase).toBe('locked');
    const result = await again.resetAndUnlock(code, NEW);
    expect(again.phase).toBe('unlocked');
    expect(result.protectedPart.tasks.some(task => task.title === CANARY.task)).toBe(true);
    // La contraseña anterior ya no sirve, la nueva sí, y el mismo código de recuperación sigue abriendo la bóveda.
    const second = ctx.restart(); await second.init();
    await expect(second.unlock({ password: PASSWORD })).rejects.toMatchObject({ code: 'invalid-password' });
    const third = ctx.restart(); await third.init();
    expect((await third.unlock({ password: NEW })).protectedPart.projects[0].name).toBe(CANARY.project);
    const fourth = ctx.restart(); await fourth.init();
    expect((await fourth.unlock({ recoveryCode: code })).protectedPart.projects[0].name).toBe(CANARY.project);
  });

  test('un código incorrecto no cambia nada: sigue bloqueado y la contraseña anterior funciona', async () => {
    const ctx = setup(); const code = await activate(ctx);
    const again = ctx.restart(); await again.init();
    const before = JSON.stringify(await ctx.store.readDescriptor());
    await expect(again.resetAndUnlock(wrongCode(code), NEW)).rejects.toThrow();
    expect(again.phase).toBe('locked');
    expect(JSON.stringify(await ctx.store.readDescriptor())).toBe(before);
    expect((await again.unlock({ password: PASSWORD })).ok).toBe(true);
  });

  test('una contraseña nueva demasiado corta se rechaza sin tocar la bóveda', async () => {
    const ctx = setup(); const code = await activate(ctx);
    const again = ctx.restart(); await again.init();
    const before = JSON.stringify(await ctx.store.readDescriptor());
    await expect(again.resetAndUnlock(code, 'corta')).rejects.toMatchObject({ code: 'weak-password' });
    expect(JSON.stringify(await ctx.store.readDescriptor())).toBe(before);
    expect(again.phase).toBe('locked');
    expect((await again.unlock({ password: PASSWORD })).ok).toBe(true);
  });

  test('restablecer solo se ofrece con el espacio bloqueado', async () => {
    const ctx = setup(); const code = await activate(ctx);
    expect(ctx.space.phase).toBe('unlocked');
    await expect(ctx.space.resetAndUnlock(code, NEW)).rejects.toMatchObject({ code: 'state' });
  });

  test('cambiar la contraseña con una nueva demasiado corta no cambia nada', async () => {
    const ctx = setup(); await activate(ctx);
    const before = JSON.stringify(await ctx.store.readDescriptor());
    await expect(ctx.space.changePassword(PASSWORD, 'corta')).rejects.toMatchObject({ code: 'weak-password' });
    expect(JSON.stringify(await ctx.store.readDescriptor())).toBe(before);
  });

  test('si la verificación de la contraseña nueva falla, no se guarda el descriptor y la anterior sigue valiendo', async () => {
    const ctx = setup(); await activate(ctx);
    const failing = { ...realVault, changePassword: async () => { throw Object.assign(new Error('No se pudo verificar la contraseña nueva.'), { code: 'verify-failed' }); } };
    const space = createProtectedSpace({ store: ctx.store, plain: ctx.plain, clock: createLockClock({ now: () => ctx.time.t }), kdfIterations: 1000, vault: failing });
    await space.init();
    const before = JSON.stringify(await ctx.store.readDescriptor());
    await expect(space.changePassword(PASSWORD, NEW)).rejects.toMatchObject({ code: 'verify-failed' });
    expect(JSON.stringify(await ctx.store.readDescriptor())).toBe(before);
    const again = ctx.restart(); await again.init();
    expect((await again.unlock({ password: PASSWORD })).protectedPart.projects[0].name).toBe(CANARY.project);
  });
});
