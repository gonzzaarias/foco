/** @jest-environment node */
import { BACKUP_DISABLED, createVaultBridge } from './bridge';
import { createFileVault } from './fileVault';
import { createVaultStore } from './vaultStore';
import { createVaultAwareAdapter } from './index';
import { createVault } from '../crypto/vault';
import { useCrypto } from '../crypto/webCrypto';

const idb = require('./testIdb');
const { webcrypto } = require('crypto');
const { TextEncoder: NodeEncoder } = require('util');
beforeAll(() => { useCrypto(webcrypto); if (typeof globalThis.TextEncoder === 'undefined') globalThis.TextEncoder = NodeEncoder; if (typeof globalThis.Blob === 'undefined') globalThis.Blob = require('buffer').Blob; });
afterAll(() => useCrypto(null));

async function setup({ collections = ['projects'], unlocked = true } = {}) {
  const factory = idb.newFactory(); const store = createVaultStore({ indexedDB: factory });
  const map = new Map();
  const plain = { getAll: async () => [...map.values()].map(r => ({ ...r })), get: async id => (map.has(id) ? { ...map.get(id) } : undefined), put: async r => { map.set(r.id, { ...r }); }, delete: async id => { map.delete(id); } };
  const files = createFileVault({ plain, store });
  const { protectedSession } = await createVault({ password: 'una contraseña larga', iterations: 1000, protectedDomain: true });
  let ws = { protection: { collections }, projects: [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B', parentId: 'p1' }], tasks: [{ id: 't1', projectId: 'p1' }, { id: 't2' }], videos: [{ id: 'v1', projectId: 'p2' }] };
  const space = { currentWorkspace: () => ws, fileSession: () => (unlocked ? protectedSession : null), setWs: value => { ws = value; } };
  let n = 0; const downloads = [];
  const bridge = createVaultBridge({ space, files, downloadBlob: (blob, name) => downloads.push(name), newId: () => `id${++n}` });
  return { bridge, map, store, downloads, space };
}
const entry = (name, text) => ({ name, bytes: new TextEncoder().encode(text) });

test('leer el espacio devuelve el de memoria y guardar nunca escribe nada', async () => {
  const { bridge, space } = await setup();
  expect(bridge.readWorkspace().data).toBe(space.currentWorkspace());
  expect(bridge.saveWorkspace({ x: 1 })).toEqual({ ok: true });
});
test('con Proyectos protegido los archivos nuevos se guardan cifrados y se leen de vuelta', async () => {
  const { bridge, map, store } = await setup();
  const result = await bridge.importDroppedFiles('p1', [entry('CANARIO.pdf', 'CANARIO-CONTENIDO')]);
  expect(result.ok).toBe(true); expect(result.value).toEqual([expect.objectContaining({ name: 'CANARIO.pdf', projectId: 'p1' })]);
  expect(map.size).toBe(0);
  expect(JSON.stringify(await store.getFile('id1'))).not.toContain('CANARIO');
  expect(new TextDecoder().decode((await bridge.readFile('id1')).value)).toBe('CANARIO-CONTENIDO');
  const exported = await bridge.exportFile('id1'); expect(exported).toEqual({ ok: true, value: 'CANARIO.pdf' });
});
test('sin proteger Proyectos los archivos van al almacén común', async () => {
  const { bridge, map } = await setup({ collections: ['ideas'] });
  await bridge.importDroppedFiles('p1', [entry('a.txt', 'hola')]);
  expect(map.size).toBe(1);
});
test('bloqueado no se pueden agregar archivos a un proyecto protegido ni se listan los protegidos', async () => {
  const unlockedCtx = await setup();
  await unlockedCtx.bridge.importDroppedFiles('p1', [entry('a.txt', 'x')]);
  const locked = await setup({ unlocked: false });
  const failed = await locked.bridge.importDroppedFiles('p1', [entry('a.txt', 'x')]);
  expect(failed.ok).toBe(false); expect(failed.error).toMatch(/Desbloque/);
  expect((await locked.bridge.listFiles('p1')).value).toEqual([]);
});
test('una carpeta inexistente se rechaza', async () => {
  const { bridge } = await setup();
  expect((await bridge.importDroppedFiles('nada', [entry('a', 'b')])).ok).toBe(false);
});
test('eliminar una carpeta borra sus subcarpetas, tareas, videos y archivos sin escribir el espacio', async () => {
  const { bridge, store } = await setup();
  await bridge.importDroppedFiles('p1', [entry('a.txt', 'x')]); await bridge.importDroppedFiles('p2', [entry('b.txt', 'y')]);
  const result = await bridge.deleteProject('p1');
  expect(result.value.workspace.projects).toEqual([]); expect(result.value.workspace.tasks).toEqual([{ id: 't2' }]); expect(result.value.workspace.videos).toEqual([]);
  expect(await store.listFiles()).toEqual([]);
});
test('las copias de seguridad quedan deshabilitadas con un mensaje claro', async () => {
  const { bridge } = await setup();
  for (const name of ['createBackup', 'inspectBackup', 'applyBackup', 'undoRestore']) expect(await bridge[name]()).toEqual({ ok: false, error: BACKUP_DISABLED });
  expect(await bridge.restoreUndoInfo()).toEqual({ ok: true, value: null });
});

describe('adaptador de almacenamiento', () => {
  // Funciones comunes con contador (la configuración de Jest reinicia las simulaciones entre pruebas).
  const counted = fn => { const wrapper = (...args) => { wrapper.calls += 1; return fn(...args); }; wrapper.calls = 0; return wrapper; };
  const local = { id: 'local', load: counted(async () => ({ data: { a: 1 } })), save: counted(async () => ({ ok: true })) };
  const space = phase => ({ phase, error: 'falló', init: counted(async () => {}), loadWorkspace: counted(async () => ({ data: { v: 1 } })), save: counted(async () => ({ ok: true, v: 1 })) });
  test('sin bóveda usa el almacenamiento local de siempre', async () => {
    const s = space('plain'); const adapter = createVaultAwareAdapter(local, s, () => true);
    expect(await adapter.load()).toEqual({ data: { a: 1 } }); await adapter.save({}); expect(local.save.calls).toBe(1); expect(s.save.calls).toBe(0);
  });
  test('con bóveda usa el protegido', async () => {
    for (const phase of ['locked', 'unlocked', 'pending-lock']) {
      const s = space(phase); const adapter = createVaultAwareAdapter(local, s, () => true);
      expect(await adapter.load()).toEqual({ data: { v: 1 } }); expect(await adapter.save({})).toEqual({ ok: true, v: 1 });
    }
  });
  test('si los datos protegidos no se pueden leer, la vista queda en solo lectura y no se escribe nada', async () => {
    const adapter = createVaultAwareAdapter(local, space('error'), () => true);
    expect(await adapter.load()).toMatchObject({ data: null, readOnly: true, error: 'falló' });
  });
  test('fuera de la web (escritorio) nunca se toca la protección', async () => {
    const s = space('locked'); const adapter = createVaultAwareAdapter(local, s, () => false);
    expect(await adapter.load()).toEqual({ data: { a: 1 } }); expect(s.init.calls).toBe(0);
  });
});
