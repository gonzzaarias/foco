import { BackupError, readArrayBuffer } from './format';
import { BACKUP_PREFERENCE_KEYS, backupFileName, createWebBackup } from './webBackup';

const nodeCrypto = require('crypto');
const sha256 = async buffer => nodeCrypto.createHash('sha256').update(Buffer.from(buffer)).digest('hex');
const buf = (...values) => new Uint8Array(values).buffer;
const asArray = buffer => Array.from(new Uint8Array(buffer));

function device({ workspace = null, files = [], prefs = {} } = {}) {
  const state = { workspace, prefs: { ...prefs }, files: new Map(files.map(f => [f.id, f])), snapshot: null, failPutAt: 0, puts: 0, failWorkspaceWrite: false, failSnapshot: false };
  const deps = {
    sha256, appVersion: '1.10.0', now: () => new Date(2026, 11, 18, 14, 5), flush: jest.fn(async () => {}),
    readWorkspaceJson: async () => state.workspace,
    writeWorkspaceJson: async json => { if (state.failWorkspaceWrite && json !== null && json !== state.previousForRollback) throw new Error('cuota llena'); state.workspace = json; },
    readPreferences: () => Object.fromEntries(BACKUP_PREFERENCE_KEYS.map(key => [key, state.prefs[key] ?? null])),
    writePreferences: values => { for (const [key, value] of Object.entries(values)) { if (value == null) delete state.prefs[key]; else state.prefs[key] = value; } },
    listFileIds: async () => [...state.files.keys()],
    readFile: async id => state.files.get(id),
    putFile: async record => { state.puts += 1; if (state.failPutAt && state.puts === state.failPutAt) throw new Error('falló IndexedDB'); state.files.set(record.id, record); },
    deleteFiles: async ids => ids.forEach(id => state.files.delete(id)),
    snapshots: { get: async () => state.snapshot, put: async record => { if (state.failSnapshot) throw new Error('sin espacio'); state.snapshot = record; }, delete: async () => { state.snapshot = null; } }
  };
  return { state, deps, backup: createWebBackup(deps) };
}
const workspaceA = JSON.stringify({ name: 'Ana', projects: [{ id: 'p1', name: 'Tesis', notesList: [{ id: 'n1' }, { id: 'n2' }] }], tasks: [{ id: 't1', title: 'A' }, { id: 't2', title: 'B' }], ideas: [{ id: 'i1' }] });
const fileA1 = { id: 'f1', projectId: 'p1', name: 'uno.txt', size: 3, bytes: buf(1, 2, 3) };
const fileA2 = { id: 'f2', projectId: 'p1', name: 'dos.txt', size: 2, bytes: buf(4, 5) };
const makeCopy = async () => {
  const source = device({ workspace: workspaceA, files: [fileA1, fileA2], prefs: { 'nexo-theme': 'dark', 'tramo-profile': '{"name":"Ana"}' } });
  const { blob, name, summary } = await source.backup.create();
  return { file: new File([blob], name), name, summary };
};

test('el nombre de la copia lleva fecha y hora', () => {
  expect(backupFileName(new Date(2026, 0, 5, 9, 7))).toBe('tramo-copia-2026-01-05-0907.tramo');
});

test('crear: guarda el espacio, los archivos y las preferencias, y la copia se puede verificar', async () => {
  const { name, summary, file } = await makeCopy();
  expect(name).toBe('tramo-copia-2026-12-18-1405.tramo');
  expect(summary).toEqual({ projects: 1, tasks: 2, ideas: 1, videos: 0, notes: 2, files: 2, bytes: 5 });
  const target = device();
  const info = await target.backup.inspect(file);
  expect(info.backup).toMatchObject({ projects: 1, tasks: 2, files: 2, bytes: 5 });
  expect(new Date(info.createdAt).getTime()).toBe(new Date(2026, 11, 18, 14, 5).getTime());
});

test('revisar no cambia nada y compara con el espacio actual', async () => {
  const { file } = await makeCopy();
  const target = device({ workspace: JSON.stringify({ tasks: [{ id: 'x' }] }), files: [{ id: 'g1', projectId: '', name: 'x', size: 1, bytes: buf(9) }] });
  const before = JSON.stringify({ w: target.state.workspace, f: [...target.state.files.keys()], s: target.state.snapshot });
  const info = await target.backup.inspect(file);
  expect(info.current).toMatchObject({ tasks: 1, projects: 0, files: 1 });
  expect(JSON.stringify({ w: target.state.workspace, f: [...target.state.files.keys()], s: target.state.snapshot })).toBe(before);
});

test('restaurar en un dispositivo vacío y deshacer deja todo como estaba', async () => {
  const { file } = await makeCopy();
  const target = device();
  await target.backup.inspect(file);
  const result = await target.backup.apply();
  expect(result.addedFiles).toBe(2);
  expect(result.data.name).toBe('Ana');
  expect(target.state.workspace).toBe(workspaceA);
  expect(asArray(target.state.files.get('f1').bytes)).toEqual([1, 2, 3]);
  expect(target.state.prefs['nexo-theme']).toBe('dark');
  expect(await target.backup.undoInfo()).toEqual({ createdAt: expect.any(String) });
  const undone = await target.backup.undo();
  expect(undone.data).toBeNull();
  expect(target.state.workspace).toBeNull();
  expect([...target.state.files.keys()]).toEqual([]);
  expect(target.state.prefs['nexo-theme']).toBeUndefined();
  expect(await target.backup.undoInfo()).toBeNull();
});

test('restaurar reemplaza el espacio pero no pisa ni borra los archivos que ya existen; deshacer solo quita los nuevos', async () => {
  const { file } = await makeCopy();
  const existingSame = { id: 'f1', projectId: 'p1', name: 'uno.txt', size: 2, bytes: buf(9, 9) };
  const existingOther = { id: 'z9', projectId: 'p1', name: 'mio.txt', size: 1, bytes: buf(7) };
  const previous = JSON.stringify({ name: 'Otro', tasks: [{ id: 'viejo' }] });
  const target = device({ workspace: previous, files: [existingSame, existingOther], prefs: { 'nexo-theme': 'light' } });
  await target.backup.inspect(file);
  const result = await target.backup.apply();
  expect(result.addedFiles).toBe(1);
  expect(target.state.workspace).toBe(workspaceA);
  expect(asArray(target.state.files.get('f1').bytes)).toEqual([9, 9]);
  expect(target.state.files.has('z9')).toBe(true);
  expect(target.state.files.has('f2')).toBe(true);
  expect(target.state.snapshot.workspaceJson).toBe(previous);
  await target.backup.undo();
  expect(target.state.workspace).toBe(previous);
  expect([...target.state.files.keys()].sort()).toEqual(['f1', 'z9']);
  expect(target.state.prefs['nexo-theme']).toBe('light');
});

test('una copia dañada se rechaza al revisar y no toca nada', async () => {
  const { file } = await makeCopy();
  const bytes = new Uint8Array(await readArrayBuffer(file));
  bytes[bytes.length - 1] ^= 1;
  const target = device({ workspace: '{"tasks":[]}' });
  await expect(target.backup.inspect(new File([bytes], 'mala.tramo'))).rejects.toThrow(BackupError);
  expect(target.state.workspace).toBe('{"tasks":[]}');
  expect(target.state.snapshot).toBeNull();
  await expect(target.backup.apply()).rejects.toThrow('Primero elegí y revisá');
});

test('no se puede aplicar sin revisar ni después de descartar', async () => {
  const { file } = await makeCopy();
  const target = device();
  await expect(target.backup.apply()).rejects.toThrow('Primero elegí y revisá');
  await target.backup.inspect(file);
  target.backup.discard();
  await expect(target.backup.apply()).rejects.toThrow('Primero elegí y revisá');
  expect(target.state.workspace).toBeNull();
});

test('si falla al guardar un archivo, vuelve todo atrás y no deja restauración a medias', async () => {
  const { file } = await makeCopy();
  const previous = '{"name":"Previo","tasks":[]}';
  const target = device({ workspace: previous, files: [{ id: 'z9', projectId: '', name: 'mio', size: 1, bytes: buf(7) }] });
  target.state.failPutAt = 2;
  await target.backup.inspect(file);
  await expect(target.backup.apply()).rejects.toThrow('Tu espacio quedó como estaba');
  expect(target.state.workspace).toBe(previous);
  expect([...target.state.files.keys()]).toEqual(['z9']);
  expect(target.state.snapshot).toBeNull();
});

test('si falla al escribir el espacio, se restauran el espacio, las preferencias y los archivos', async () => {
  const { file } = await makeCopy();
  const previous = '{"name":"Previo","tasks":[]}';
  const target = device({ workspace: previous, prefs: { 'nexo-theme': 'light' } });
  target.state.previousForRollback = previous;
  target.state.failWorkspaceWrite = true;
  await target.backup.inspect(file);
  await expect(target.backup.apply()).rejects.toThrow(BackupError);
  expect(target.state.workspace).toBe(previous);
  expect(target.state.prefs['nexo-theme']).toBe('light');
  expect([...target.state.files.keys()]).toEqual([]);
  expect(target.state.snapshot).toBeNull();
});

test('si no se puede guardar el punto de restauración, no se cambia nada', async () => {
  const { file } = await makeCopy();
  const target = device({ workspace: '{"tasks":[]}' });
  target.state.failSnapshot = true;
  await target.backup.inspect(file);
  await expect(target.backup.apply()).rejects.toThrow('no se cambió nada');
  expect(target.state.workspace).toBe('{"tasks":[]}');
  expect(target.state.files.size).toBe(0);
});

test('deshacer sin restauración previa avisa', async () => {
  await expect(device().backup.undo()).rejects.toThrow('No hay una restauración para deshacer');
});

test('antes de crear o restaurar se espera a que termine el guardado pendiente', async () => {
  const { file } = await makeCopy();
  const target = device();
  await target.backup.create();
  await target.backup.inspect(file);
  await target.backup.apply();
  expect(target.deps.flush).toHaveBeenCalledTimes(2);
});
