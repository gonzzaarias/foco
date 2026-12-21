/** @jest-environment node */
import { createFileVault, FileVaultError } from './fileVault';
import { createVaultStore } from './vaultStore';
import { createVault } from '../crypto/vault';
import { useCrypto } from '../crypto/webCrypto';

const idb = require('./testIdb');
const { webcrypto } = require('crypto');
const { TextEncoder: NodeEncoder } = require('util');
beforeAll(() => { useCrypto(webcrypto); if (typeof globalThis.TextEncoder === 'undefined') globalThis.TextEncoder = NodeEncoder; });
afterAll(() => useCrypto(null));

const memoryPlain = () => { const rows = new Map(); return { rows, getAll: async () => [...rows.values()].map(r => ({ ...r })), get: async id => (rows.has(id) ? { ...rows.get(id) } : undefined), put: async r => { rows.set(r.id, { ...r }); }, delete: async id => { rows.delete(id); } }; };
const file = (id, projectId, name, text) => ({ id, projectId, name, size: text.length, bytes: new TextEncoder().encode(text).buffer });
const dump = async factory => new Promise((resolve, reject) => { const request = factory.open('tramo-web-vault', 1); request.onsuccess = () => { const db = request.result; const tx = db.transaction(['files'], 'readonly'); const all = tx.objectStore('files').getAll(); let out = ''; all.onsuccess = () => { out = JSON.stringify(all.result); }; tx.oncomplete = () => { db.close(); resolve(out); }; tx.onerror = () => reject(tx.error); }; });
async function setup() {
  const factory = idb.newFactory(); const store = createVaultStore({ indexedDB: factory }); const plain = memoryPlain();
  const { protectedSession } = await createVault({ password: 'una contraseña larga', iterations: 1000, protectedDomain: true });
  return { factory, store, plain, session: protectedSession, vault: createFileVault({ plain, store }) };
}

test('proteger mueve el archivo al almacén cifrado: ni su nombre ni su contenido quedan legibles', async () => {
  const { vault, plain, session, factory } = await setup();
  await plain.put(file('f1', 'p1', 'CANARIO-ARCHIVO.pdf', 'CANARIO-CONTENIDO-SECRETO')); await plain.put(file('f2', 'p2', 'comun.txt', 'hola'));
  await vault.reconcile({ protectedFileIds: new Set(['f1']), session });
  expect(plain.rows.has('f1')).toBe(false); expect(plain.rows.has('f2')).toBe(true);
  const raw = await dump(factory);
  expect(raw).not.toContain('CANARIO'); expect(raw).not.toContain('pdf');
  const opened = await vault.get('f1', session);
  expect(opened.name).toBe('CANARIO-ARCHIVO.pdf'); expect(new TextDecoder().decode(opened.bytes)).toBe('CANARIO-CONTENIDO-SECRETO');
  expect(await vault.listMeta()).toEqual(expect.arrayContaining([{ id: 'f1', projectId: 'p1', size: 25, sealed: true }, expect.objectContaining({ id: 'f2', sealed: false })]));
});
test('el nombre no aparece en la lista de metadatos', async () => {
  const { vault, plain, session } = await setup();
  await plain.put(file('f1', 'p1', 'CANARIO.pdf', 'x')); await vault.reconcile({ protectedFileIds: ['f1'], session });
  expect(JSON.stringify(await vault.listMeta())).not.toContain('CANARIO');
});
test('con el espacio bloqueado no se abre un archivo protegido ni se guardan nuevos', async () => {
  const { vault, plain, session } = await setup();
  await plain.put(file('f1', 'p1', 'a.txt', 'x')); await vault.reconcile({ protectedFileIds: ['f1'], session });
  await expect(vault.get('f1', null)).rejects.toMatchObject({ code: 'locked' });
  await expect(vault.put(file('f9', 'p1', 'n.txt', 'y'), { sealed: true, session: null })).rejects.toBeInstanceOf(FileVaultError);
  await expect(vault.reconcile({ protectedFileIds: [], session: null })).rejects.toMatchObject({ code: 'locked' });
});
test('desproteger devuelve el archivo íntegro al almacén común', async () => {
  const { vault, plain, session, store } = await setup();
  await plain.put(file('f1', 'p1', 'a.txt', 'contenido original')); await vault.reconcile({ protectedFileIds: ['f1'], session });
  await vault.reconcile({ protectedFileIds: [], session });
  expect(await store.getFile('f1')).toBeNull();
  expect(plain.rows.get('f1').name).toBe('a.txt'); expect(new TextDecoder().decode(plain.rows.get('f1').bytes)).toBe('contenido original');
});
test('con deleteOriginals=false solo copia y verifica; el original queda y repetir es inofensivo', async () => {
  const { vault, plain, session, store } = await setup();
  await plain.put(file('f1', 'p1', 'a.txt', 'datos'));
  await vault.reconcile({ protectedFileIds: ['f1'], session, deleteOriginals: false });
  await vault.reconcile({ protectedFileIds: ['f1'], session, deleteOriginals: false });
  expect(plain.rows.has('f1')).toBe(true); expect(await store.getFile('f1')).not.toBeNull();
  await vault.reconcile({ protectedFileIds: ['f1'], session });
  expect(plain.rows.has('f1')).toBe(false);
});
test('si la copia no se puede verificar no se borra el original', async () => {
  const { vault, plain, session, store } = await setup();
  await plain.put(file('f1', 'p1', 'a.txt', 'datos'));
  const real = store.putFile; store.putFile = async record => real({ ...record, bytes: record.bytes.slice(0, -4) + 'AAAA' }); // copia dañada
  await expect(vault.reconcile({ protectedFileIds: ['f1'], session })).rejects.toMatchObject({ code: 'reconcile-failed' });
  expect(plain.rows.has('f1')).toBe(true);
  store.putFile = real;
});
test('interrupción a mitad: el original sigue y la próxima conciliación termina el trabajo', async () => {
  const { vault, plain, session, store } = await setup();
  await plain.put(file('f1', 'p1', 'a.txt', 'datos')); await plain.put(file('f2', 'p1', 'b.txt', 'otros'));
  const real = store.putFile; let calls = 0;
  store.putFile = async record => { calls += 1; if (calls === 2) throw new Error('se cortó'); return real(record); };
  await expect(vault.reconcile({ protectedFileIds: ['f1', 'f2'], session })).rejects.toMatchObject({ code: 'reconcile-failed' });
  expect(plain.rows.has('f2')).toBe(true);
  store.putFile = real;
  await vault.reconcile({ protectedFileIds: ['f1', 'f2'], session });
  expect(plain.rows.size).toBe(0); expect((await store.listFiles()).length).toBe(2);
});
test('remove borra de los dos lugares', async () => {
  const { vault, plain, session, store } = await setup();
  await plain.put(file('f1', 'p1', 'a.txt', 'x')); await plain.put(file('f2', 'p1', 'b.txt', 'y'));
  await vault.reconcile({ protectedFileIds: ['f1'], session });
  await vault.remove('f1'); await vault.remove('f2');
  expect(plain.rows.size).toBe(0); expect(await store.getFile('f1')).toBeNull();
});
