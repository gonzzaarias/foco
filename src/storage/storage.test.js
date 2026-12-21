import { createLocalAdapter } from './localAdapter';
import { createSaveQueue } from './saveQueue';
import { createWorkspaceStorage, readStorageMode, STORAGE_MODE_KEY } from './index';

const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

describe('adaptador local', () => {
  test('lee del puente aunque sea sincrónico', async () => {
    const bridge = { readWorkspace: jest.fn(() => ({ data: { name: 'Ana' }, error: '', readOnly: false })) };
    await expect(createLocalAdapter(() => bridge).load()).resolves.toEqual({ data: { name: 'Ana' }, error: '', readOnly: false });
  });

  test('lee del puente aunque sea asincrónico', async () => {
    const bridge = { readWorkspace: jest.fn(async () => ({ data: { name: 'Luz' }, error: '', readOnly: false })) };
    expect((await createLocalAdapter(() => bridge).load()).data.name).toBe('Luz');
  });

  test('si no hay puente o responde algo inválido, la lectura falla en vez de inventar un espacio vacío', async () => {
    await expect(createLocalAdapter(() => undefined).load()).rejects.toThrow('no está disponible');
    await expect(createLocalAdapter(() => ({ readWorkspace: () => undefined })).load()).rejects.toThrow('no está disponible');
  });

  test('inicia la escritura de inmediato, sin esperar un turno', async () => {
    const bridge = { saveWorkspace: jest.fn(() => ({ ok: true })) };
    const pending = createLocalAdapter(() => bridge).save({ name: 'Ana' });
    expect(bridge.saveWorkspace).toHaveBeenCalledTimes(1);
    await expect(pending).resolves.toEqual({ ok: true });
  });

  test('informa el error del puente y la falta de puente sin lanzar', async () => {
    const bridge = { saveWorkspace: () => ({ ok: false, error: 'Disco lleno' }) };
    await expect(createLocalAdapter(() => bridge).save({})).resolves.toEqual({ ok: false, error: 'Disco lleno' });
    expect((await createLocalAdapter(() => undefined).save({})).ok).toBe(false);
    expect((await createLocalAdapter(() => ({ saveWorkspace: () => null })).save({})).ok).toBe(false);
  });
});

describe('cola de guardado', () => {
  test('la primera escritura arranca de inmediato', () => {
    const save = jest.fn(async () => ({ ok: true }));
    createSaveQueue(save).save('a');
    expect(save).toHaveBeenCalledWith('a');
  });

  test('guarda de a una por vez y, si llegan varios cambios, solo el más reciente', async () => {
    const gates = [deferred(), deferred(), deferred()];
    const calls = [];
    const save = jest.fn(async data => { calls.push(data); await gates[calls.length - 1].promise; return { ok: true, data }; });
    const queue = createSaveQueue(save);
    const first = queue.save('v1');
    const second = queue.save('v2');
    const third = queue.save('v3');
    await flushPromises();
    expect(calls).toEqual(['v1']);
    gates[0].resolve();
    await flushPromises();
    expect(calls).toEqual(['v1', 'v3']);
    gates[1].resolve();
    expect((await first).data).toBe('v1');
    expect((await second).data).toBe('v3');
    expect((await third).data).toBe('v3');
    await queue.flush();
    expect(save).toHaveBeenCalledTimes(2);
  });

  test('una escritura que falla no bloquea la siguiente ni se pierde el dato nuevo', async () => {
    const save = jest.fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ ok: true });
    const queue = createSaveQueue(save, { fallbackError: 'No se pudo guardar.' });
    expect(await queue.save('v1')).toEqual({ ok: false, error: 'No se pudo guardar.' });
    expect(await queue.save('v2')).toEqual({ ok: true });
    expect(save).toHaveBeenLastCalledWith('v2');
  });

  test('una respuesta inválida se trata como error', async () => {
    const queue = createSaveQueue(async () => undefined, { fallbackError: 'Fallo' });
    expect(await queue.save('x')).toEqual({ ok: false, error: 'Fallo' });
  });

  test('flush informa el resultado del último guardado, para no bloquear sin haber guardado', async () => {
    const results = [{ ok: true }, { ok: false, error: 'sin espacio' }];
    const queue = createSaveQueue(async () => results.shift());
    expect(await queue.flush()).toEqual({ ok: true }); // sin guardados todavía
    await queue.save({ a: 1 });
    expect(await queue.flush()).toEqual({ ok: true });
    await queue.save({ a: 2 });
    expect(await queue.flush()).toEqual({ ok: false, error: 'sin espacio' });
  });

  test('flush espera a lo pendiente', async () => {
    const gate = deferred();
    const queue = createSaveQueue(async () => { await gate.promise; return { ok: true }; });
    queue.save('a'); queue.save('b');
    let done = false;
    queue.flush().then(() => { done = true; });
    await flushPromises();
    expect(done).toBe(false);
    gate.resolve();
    await queue.flush();
    await flushPromises();
    expect(done).toBe(true);
  });
});

describe('selección de modalidad', () => {
  const adapter = id => ({ id, load: jest.fn(async () => ({ data: { from: id }, error: '', readOnly: false })), save: jest.fn(async () => ({ ok: true })) });

  test('por defecto usa la modalidad local', async () => {
    localStorage.removeItem(STORAGE_MODE_KEY);
    expect(readStorageMode()).toBe('local');
    const local = adapter('local');
    const storage = createWorkspaceStorage({ adapters: { local } });
    expect(storage.mode).toBe('local');
    expect((await storage.load()).data.from).toBe('local');
  });

  test('si se pide otra modalidad que existe, la aplicación no cambia: solo se cambia el adaptador', async () => {
    const local = adapter('local'); const remote = adapter('remote');
    const storage = createWorkspaceStorage({ adapters: { local, remote }, mode: 'remote' });
    expect(storage.mode).toBe('remote');
    expect((await storage.load()).data.from).toBe('remote');
    await storage.save({ name: 'x' });
    expect(remote.save).toHaveBeenCalledWith({ name: 'x' });
    expect(local.save).not.toHaveBeenCalled();
    expect(local.load).not.toHaveBeenCalled();
  });

  test('si la modalidad pedida no está disponible, usa la local y lo informa', async () => {
    const local = adapter('local');
    const storage = createWorkspaceStorage({ adapters: { local }, mode: 'remote' });
    expect(storage.mode).toBe('local');
    expect(storage.requestedMode).toBe('remote');
    await storage.save({ name: 'x' });
    expect(local.save).toHaveBeenCalledTimes(1);
  });

  test('rechaza adaptadores incompletos y la falta de adaptador local', () => {
    expect(() => createWorkspaceStorage({ adapters: { local: { load: () => {} } } })).toThrow('load() y save()');
    expect(() => createWorkspaceStorage({ adapters: { remote: adapter('remote') }, mode: 'local' })).toThrow('adaptador de almacenamiento local');
  });

  test('lee la modalidad guardada y tolera que el almacenamiento falle', () => {
    localStorage.setItem(STORAGE_MODE_KEY, 'remote');
    expect(readStorageMode()).toBe('remote');
    const spy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('bloqueado'); });
    expect(readStorageMode()).toBe('local');
    spy.mockRestore();
    localStorage.removeItem(STORAGE_MODE_KEY);
  });
});

describe('registro de cambios en el guardado', () => {
  const makeStorage = tracking => {
    const saved = [];
    const adapter = { load: async () => ({ data: null }), save: async data => { saved.push(data); return { ok: true }; } };
    return { saved, storage: createWorkspaceStorage({ adapters: { local: adapter }, mode: 'local', tracking: () => tracking }) };
  };

  test('si el registro está apagado, guarda los datos tal cual', async () => {
    const { saved, storage } = makeStorage(false);
    const data = { projects: [], tasks: [{ id: 'a', title: 'x' }] };
    await storage.save(data);
    expect(saved[0]).toBe(data);
    expect(storage.tracking()).toBe(false);
  });

  test('si está encendido, agrega la versión y marca lo que cambió', async () => {
    const { saved, storage } = makeStorage(true);
    storage.rebase({ projects: [], tasks: [{ id: 'a', title: 'x' }] });
    await storage.save({ projects: [], tasks: [{ id: 'a', title: 'x' }, { id: 'b', title: 'y' }] });
    expect(saved[0].schemaVersion).toBe(1);
    expect(saved[0].tasks[1].modifiedAt).toEqual(expect.any(String));
    expect(saved[0].tasks[0].modifiedAt).toBeUndefined();
  });

  test('si el registro de cambios fallara, igual se guarda', async () => {
    const saved = [];
    const adapter = { load: async () => ({ data: null }), save: async data => { saved.push(data); return { ok: true }; } };
    const broken = { rebase() {}, track() { throw new Error('falla'); } };
    const storage = createWorkspaceStorage({ adapters: { local: adapter }, mode: 'local', tracking: () => true, tracker: broken });
    const data = { projects: [] };
    const result = await storage.save(data);
    expect(result.ok).toBe(true);
    expect(saved[0]).toBe(data);
  });
});

describe('retry de la cola de guardado', () => {
  test('retry vuelve a ejecutar el guardado que falló, con los mismos datos', async () => {
    const calls = [];
    const results = [{ ok: false, error: 'sin espacio' }, { ok: false, error: 'sin espacio' }, { ok: true }];
    const queue = createSaveQueue(async data => { calls.push(data); return results.shift(); });
    await queue.save({ v: 1 });
    expect(await queue.retry()).toEqual({ ok: false, error: 'sin espacio' });
    expect(await queue.retry()).toEqual({ ok: true });
    expect(calls).toEqual([{ v: 1 }, { v: 1 }, { v: 1 }]);
  });
  test('retry no guarda de nuevo si el último guardado salió bien', async () => {
    const save = jest.fn(async () => ({ ok: true }));
    const queue = createSaveQueue(save);
    await queue.save({ v: 1 });
    expect(await queue.retry()).toEqual({ ok: true });
    expect(save).toHaveBeenCalledTimes(1);
  });
  test('un guardado posterior exitoso reemplaza al fallido: retry no lo repite', async () => {
    const save = jest.fn().mockResolvedValueOnce({ ok: false, error: 'x' }).mockResolvedValue({ ok: true });
    const queue = createSaveQueue(save);
    await queue.save({ v: 1 });
    await queue.save({ v: 2 });
    await queue.retry();
    expect(save).toHaveBeenCalledTimes(2);
  });
  test('createWorkspaceStorage expone retry', async () => {
    const save = jest.fn().mockResolvedValueOnce({ ok: false, error: 'x' }).mockResolvedValue({ ok: true });
    const storage = createWorkspaceStorage({ adapters: { local: { id: 'local', load: async () => ({}), save } }, mode: 'local' });
    await storage.save({ v: 1 });
    expect(await storage.retry()).toEqual({ ok: true });
    expect(save).toHaveBeenCalledTimes(2);
  });
});
