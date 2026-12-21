/** @jest-environment node */
// Integración con la cola de guardado REAL: un guardado falla, el bloqueo queda pendiente y «Reintentar»
// tiene que volver a ejecutar el guardado (no solo leer el resultado fallido anterior).
import { createProtectedSpace } from './protectedSpace';
import { createVaultStore } from './vaultStore';
import { createLockClock } from './lockClock';
import { createSaveQueue } from '../storage/saveQueue';
import { useCrypto } from '../crypto/webCrypto';

const idb = require('./testIdb');
const { webcrypto } = require('crypto');
const { TextEncoder: NodeEncoder } = require('util');
beforeAll(() => { useCrypto(webcrypto); if (typeof globalThis.TextEncoder === 'undefined') globalThis.TextEncoder = NodeEncoder; });
afterAll(() => useCrypto(null));

const PASSWORD = 'una contraseña larga';
const OLD_TASK = 'CANARIO-TAREA-9X';
const NEW_TASK = 'CANARIO-TAREA-FALLA-8W';

const baseWorkspace = () => ({
  name: 'Ana', schemaVersion: 1, protection: { collections: ['projects'] },
  projects: [{ id: 'p1', name: 'CANARIO-PROYECTO-7Q', notesList: [], links: [] }],
  tasks: [{ id: 't1', title: OLD_TASK, projectId: 'p1', done: false }],
  focusBlocks: [], ideas: [], videos: [], videoFolders: [], learningEntries: [], goals: [], deleted: []
});

function memoryPlain(initial) {
  let data = JSON.stringify(initial);
  return { clearExtras() {}, exists: () => data !== null, read: () => (data ? JSON.parse(data) : null), write: value => { data = JSON.stringify(value); }, clear: () => { data = null; } };
}

// Arma el espacio protegido con la cola de guardado real conectada igual que en la aplicación (flush y retry).
async function setup() {
  const factory = idb.newFactory();
  const store = createVaultStore({ indexedDB: factory });
  let queue = null;
  const space = createProtectedSpace({
    store, plain: memoryPlain(baseWorkspace()), kdfIterations: 1000,
    clock: createLockClock({ now: () => 1000000, inactivityMs: 60000, graceMs: 120000 }),
    flush: () => queue.flush(), retry: () => queue.retry()
  });
  queue = createSaveQueue(data => space.save(data));
  await space.init();
  await space.prepareActivation({ password: PASSWORD });
  await space.commitActivation(baseWorkspace());
  const generation = async () => (await store.readCommit()).generation;
  // Interruptor de fallas: mientras está activo, la escritura en IndexedDB falla como si no hubiera espacio.
  const realCommit = store.commit.bind(store);
  const disk = { failing: false, attempts: 0 };
  store.commit = async (...args) => {
    if (disk.failing) { disk.attempts += 1; throw Object.assign(new Error('Sin espacio.'), { code: 'quota' }); }
    return realCommit(...args);
  };
  const withToken = ws => ({ ...ws, protection: { ...ws.protection, session: space.sessionToken() } });
  return { space, queue, store, disk, generation, withToken };
}

test('Reintentar vuelve a guardar después de un fallo y conserva el cambio pendiente', async () => {
  const { space, queue, disk, generation, withToken } = await setup();
  expect(space.phase).toBe('unlocked');
  const before = await generation();

  const edited = baseWorkspace();
  edited.tasks = [...edited.tasks, { id: 't9', title: NEW_TASK, projectId: 'p1', done: false }];
  disk.failing = true;
  const saved = await queue.save(withToken(edited));
  expect(saved.ok).toBe(false);
  expect(await generation()).toBe(before);

  // Bloquear con el guardado roto: queda pendiente, sin soltar las claves ni descartar nada.
  const locking = await space.lock();
  expect(locking).toMatchObject({ locked: false, pending: true });
  expect(space.phase).toBe('pending-lock');

  // Reintentar con el guardado todavía fallando: de verdad lo intenta, y sigue pendiente y reintentable.
  const attemptsBefore = disk.attempts;
  const stillFailing = await space.retryLock();
  expect(disk.attempts).toBeGreaterThan(attemptsBefore);
  expect(stillFailing).toMatchObject({ locked: false, pending: true });
  expect(space.phase).toBe('pending-lock');
  expect(await generation()).toBe(before);

  // Se libera el espacio: Reintentar guarda de verdad, la generación avanza y recién entonces bloquea.
  disk.failing = false;
  const done = await space.retryLock();
  expect(done.locked).toBe(true);
  expect(space.phase).toBe('locked');
  expect(await generation()).toBe(before + 1);

  // Los datos recuperados se conservan: al desbloquear está la tarea que no se había podido guardar.
  const unlocked = await space.unlock({ password: PASSWORD });
  const titles = unlocked.protectedPart.tasks.map(task => task.title).sort();
  expect(titles).toEqual([NEW_TASK, OLD_TASK].sort());
});

test('Reintentar no pisa un guardado posterior que sí funcionó', async () => {
  const { space, queue, disk, generation, withToken } = await setup();
  const first = baseWorkspace();
  first.tasks = [...first.tasks, { id: 't8', title: 'CAMBIO-QUE-FALLA', projectId: 'p1', done: false }];
  disk.failing = true;
  expect((await queue.save(withToken(first))).ok).toBe(false);

  // Después, un cambio más nuevo se guarda bien (el espacio se guarda completo, así que reemplaza al anterior).
  disk.failing = false;
  const second = baseWorkspace();
  second.tasks = [...second.tasks, { id: 't7', title: 'CAMBIO-NUEVO', projectId: 'p1', done: false }];
  expect((await queue.save(withToken(second))).ok).toBe(true);
  const saved = await generation();

  expect((await space.lock()).locked).toBe(true);
  expect(await generation()).toBe(saved); // bloquear no reescribió el cambio viejo
  const unlocked = await space.unlock({ password: PASSWORD });
  expect(unlocked.protectedPart.tasks.map(task => task.title)).toContain('CAMBIO-NUEVO');
  expect(unlocked.protectedPart.tasks.map(task => task.title)).not.toContain('CAMBIO-QUE-FALLA');
});
