/** @jest-environment node */
import { StoreError, createVaultStore } from './vaultStore';

const idb = require('./testIdb');
const IDBObjectStore = idb.objectStoreClass();
const fresh = () => { const factory = idb.newFactory(); return { factory, store: createVaultStore({ indexedDB: factory, now: () => new Date('2030-01-01T00:00:00Z') }) }; };
const failsWith = async (promise, code) => { await expect(promise).rejects.toBeInstanceOf(StoreError); await expect(promise).rejects.toMatchObject({ code }); };

describe('descriptor', () => {
  test('se guarda y se lee tal cual; sin guardar devuelve null', async () => {
    const { store } = fresh();
    expect(await store.readDescriptor()).toBeNull();
    await store.writeDescriptor({ format: 'tramo-web-vault', keyId: 'k' });
    expect(await store.readDescriptor()).toEqual({ format: 'tramo-web-vault', keyId: 'k' });
  });
});

describe('escritura atómica de los dos grupos', () => {
  test('sin escrituras no hay nada que cargar', async () => {
    expect(await fresh().store.load()).toBeNull();
  });
  test('ida y vuelta: los dos grupos y la generación se leen juntos', async () => {
    const { store } = fresh();
    expect(await store.commit({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1' })).toEqual({ generation: 1 });
    expect(await store.load()).toMatchObject({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1', recovered: false });
  });
  test('persiste al "reabrir" la base (otra instancia sobre la misma fábrica)', async () => {
    const { factory, store } = fresh();
    await store.commit({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1' });
    store.close();
    const reopened = createVaultStore({ indexedDB: factory });
    expect(await reopened.load()).toMatchObject({ generation: 1, general: 'tw1.G1' });
  });
  test('el grupo protegido puede ser nulo', async () => {
    const { store } = fresh();
    await store.commit({ generation: 1, general: 'tw1.G1', protectedPart: null });
    expect((await store.load()).protectedPart).toBeNull();
  });
  test('cada escritura confirmada reemplaza a la anterior', async () => {
    const { store } = fresh();
    await store.commit({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1' });
    await store.commit({ generation: 2, general: 'tw1.G2', protectedPart: 'tw1.P2' });
    expect(await store.load()).toMatchObject({ generation: 2, general: 'tw1.G2', protectedPart: 'tw1.P2' });
  });
  test('una falla en medio de la transacción no deja datos a medias', async () => {
    const { store } = fresh();
    await store.commit({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1' });
    const original = IDBObjectStore.prototype.put; let calls = 0;
    const spy = jest.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function patched(...args) {
      calls += 1;
      if (calls === 2) throw Object.assign(new Error('sin espacio'), { name: 'QuotaExceededError' }); // falla justo después de escribir el grupo general
      return original.apply(this, args);
    });
    await failsWith(store.commit({ generation: 2, general: 'tw1.G2', protectedPart: 'tw1.P2' }), 'quota');
    spy.mockRestore();
    expect(await store.load()).toMatchObject({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1', recovered: false }); // todo como estaba
    expect(await store.commit({ generation: 2, general: 'tw1.G2', protectedPart: 'tw1.P2' })).toEqual({ generation: 2 }); // y se puede reintentar
  });
  test('cuota agotada y errores de E/S se informan con un código y mensaje claros', async () => {
    const { store } = fresh();
    const spy = jest.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw Object.assign(new Error('x'), { name: 'QuotaExceededError' }); });
    await failsWith(store.commit({ generation: 1, general: 'a', protectedPart: 'b' }), 'quota');
    spy.mockImplementation(() => { throw new Error('falla rara'); });
    await failsWith(store.commit({ generation: 1, general: 'a', protectedPart: 'b' }), 'io');
    spy.mockRestore();
  });
  test('si lo leído después de escribir no coincide, se informa y no se da por completado', async () => {
    const { store } = fresh();
    const original = IDBObjectStore.prototype.put;
    const spy = jest.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function tamper(value, ...rest) {
      if (value && value.id === 'general') return original.call(this, { ...value, sealed: 'tw1.ADULTERADO' }, ...rest); // lo escrito difiere de lo pedido
      return original.call(this, value, ...rest);
    });
    await failsWith(store.commit({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1' }), 'verify-failed');
    spy.mockRestore();
  });
  test('rechaza datos que no vienen cifrados o generaciones inválidas', async () => {
    const { store } = fresh();
    await failsWith(store.commit({ generation: 0, general: 'a', protectedPart: 'b' }), 'invalid');
    await failsWith(store.commit({ generation: 1, general: { texto: 'plano' }, protectedPart: null }), 'invalid');
    await failsWith(store.commit({ generation: 1, general: 'a', protectedPart: 5 }), 'invalid');
  });
});

describe('recuperación', () => {
  const corrupt = async (factory, mutate) => new Promise((resolve, reject) => {
    const request = factory.open('tramo-web-vault', 1);
    request.onsuccess = () => { const db = request.result; const tx = db.transaction(['meta', 'partitions'], 'readwrite'); mutate(tx); tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
  });
  test('si un grupo no coincide con la confirmación, se usa la generación anterior consistente', async () => {
    const { factory, store } = fresh();
    await store.commit({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1' });
    await store.commit({ generation: 2, general: 'tw1.G2', protectedPart: 'tw1.P2' });
    store.close();
    await corrupt(factory, tx => tx.objectStore('partitions').put({ id: 'protected', generation: 1, sealed: 'tw1.VIEJO' }));
    const fallback = await createVaultStore({ indexedDB: factory }).load();
    expect(fallback).toMatchObject({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1', recovered: true });
  });
  test('si no hay una generación anterior consistente, no inventa nada: informa y no modifica', async () => {
    const { factory, store } = fresh();
    await store.commit({ generation: 1, general: 'tw1.G1', protectedPart: 'tw1.P1' });
    store.close();
    await corrupt(factory, tx => tx.objectStore('partitions').put({ id: 'general', generation: 9, sealed: 'x' }));
    await failsWith(createVaultStore({ indexedDB: factory }).load(), 'inconsistent');
  });
  test('la confirmación con migración pendiente se conserva para retomarla', async () => {
    const { store } = fresh();
    await store.commit({ generation: 1, general: 'tw1.G1', protectedPart: null, migration: { from: 'plaintext', done: false } });
    expect((await store.load()).migration).toEqual({ from: 'plaintext', done: false });
  });
});

describe('entorno sin IndexedDB', () => {
  test('informa que no está disponible en lugar de fallar en silencio', async () => {
    const store = createVaultStore({ indexedDB: null });
    await failsWith(store.readDescriptor(), 'unavailable');
    await failsWith(store.commit({ generation: 1, general: 'a', protectedPart: null }), 'unavailable');
  });
  test('clear() borra todo', async () => {
    const { store } = fresh();
    await store.writeDescriptor({ keyId: 'k' }); await store.commit({ generation: 1, general: 'a', protectedPart: null });
    await store.clear();
    expect(await store.readDescriptor()).toBeNull(); expect(await store.load()).toBeNull();
  });
});

describe('generación anterior', () => {
  test('dropPrevious borra la copia anterior en la misma escritura (no queda nada legible de lo viejo)', async () => {
    const { store, factory } = fresh();
    await store.commit({ generation: 1, general: 'pj1.VIEJO-LEGIBLE', protectedPart: 'tw1.P1' });
    await store.commit({ generation: 2, general: 'pj1.NUEVO', protectedPart: 'tw1.P2', dropPrevious: true });
    const dump = await new Promise((resolve, reject) => {
      const request = factory.open('tramo-web-vault', 1);
      request.onsuccess = () => { const db = request.result; const out = []; const tx = db.transaction(['partitions'], 'readonly'); const all = tx.objectStore('partitions').getAll(); all.onsuccess = () => out.push(...all.result); tx.oncomplete = () => { db.close(); resolve(JSON.stringify(out)); }; tx.onerror = () => reject(tx.error); };
    });
    expect(dump).not.toContain('VIEJO-LEGIBLE');
    expect(await store.load()).toMatchObject({ generation: 2, general: 'pj1.NUEVO' });
  });
});

describe('marca de migración', () => {
  test('se actualiza sin tocar los datos ni la generación', async () => {
    const { store } = fresh();
    await store.commit({ generation: 3, general: 'tw1.G', protectedPart: 'tw1.P', migration: { from: 'plaintext', done: false } });
    await store.setMigration({ from: 'plaintext', done: true });
    expect(await store.load()).toMatchObject({ generation: 3, general: 'tw1.G', protectedPart: 'tw1.P', migration: { from: 'plaintext', done: true } });
  });
  test('sin confirmación previa no inventa una', async () => {
    const { store } = fresh();
    await store.setMigration({ done: true });
    expect(await store.load()).toBeNull();
  });
});
