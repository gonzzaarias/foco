import { BackupError, encodeBackup, readArrayBuffer, readBackupEntry, verifyBackup } from './format';

const nodeCrypto = require('crypto');
const sha256 = async buffer => nodeCrypto.createHash('sha256').update(Buffer.from(buffer)).digest('hex');
const bytesOf = (...values) => new Uint8Array(values);
const workspaceJson = JSON.stringify({ name: 'Ana', projects: [{ id: 'p1', name: 'Tesis' }], tasks: [{ id: 't1', title: 'Tarea uno' }], ideas: [] });
const sample = (extra = {}) => encodeBackup({
  workspaceJson, preferences: { 'nexo-theme': 'dark' }, appVersion: '1.10.0', createdAt: '2026-12-18T14:05:00.000Z', sha256,
  files: [{ id: 'f1', projectId: 'p1', name: 'ñandú.txt', bytes: bytesOf(1, 2, 3, 4) }, { id: 'f2', projectId: 'p1', name: 'vacío.bin', bytes: new Uint8Array(0) }],
  ...extra
});
const asFile = (blob, name = 'copia.tramo') => new File([blob], name);
const patched = async (blob, find, replace) => {
  const bytes = new Uint8Array(await readArrayBuffer(blob));
  const text = Buffer.from(bytes).toString('latin1');
  const index = text.indexOf(find);
  expect(index).toBeGreaterThan(-1);
  Buffer.from(replace, 'latin1').copy(bytes, index);
  return asFile(new Blob([bytes]));
};

test('una copia se escribe y se verifica completa, con nombres con acentos y archivos vacíos', async () => {
  const file = asFile(await sample());
  const verified = await verifyBackup(file, { sha256 });
  expect(verified.workspace.name).toBe('Ana');
  expect(verified.header.appVersion).toBe('1.10.0');
  expect(verified.header.preferences).toEqual({ 'nexo-theme': 'dark' });
  expect(verified.header.files.map(f => [f.id, f.name, f.size])).toEqual([['f1', 'ñandú.txt', 4], ['f2', 'vacío.bin', 0]]);
  expect(new Uint8Array(await readBackupEntry(file, verified, verified.header.files[0], { sha256 }))).toEqual(bytesOf(1, 2, 3, 4));
  expect((await readBackupEntry(file, verified, verified.header.files[1], { sha256 })).byteLength).toBe(0);
});

test('una copia sin archivos también es válida', async () => {
  const verified = await verifyBackup(asFile(await sample({ files: [] })), { sha256 });
  expect(verified.header.files).toEqual([]);
});

test('rechaza archivos que no son copias', async () => {
  await expect(verifyBackup(asFile(new Blob(['hola, esto no es una copia de Tramo'])), { sha256 })).rejects.toThrow('no es una copia de seguridad de Tramo');
  await expect(verifyBackup(asFile(new Blob([])), { sha256 })).rejects.toThrow(BackupError);
  await expect(verifyBackup(null, { sha256 })).rejects.toThrow(BackupError);
});

test('detecta una copia cortada', async () => {
  const blob = await sample();
  await expect(verifyBackup(asFile(blob.slice(0, blob.size - 2)), { sha256 })).rejects.toThrow('dañada o incompleta');
  await expect(verifyBackup(asFile(blob.slice(0, 20)), { sha256 })).rejects.toThrow('dañada o incompleta');
});

test('detecta un encabezado imposible', async () => {
  const blob = new Blob(['TRAMOBK1', new Uint8Array([255, 255, 255, 255]), 'x']);
  await expect(verifyBackup(asFile(blob), { sha256 })).rejects.toThrow('dañada o incompleta');
});

test('detecta un archivo adjunto alterado y dice cuál', async () => {
  const blob = await sample();
  const bytes = new Uint8Array(await readArrayBuffer(blob));
  bytes[bytes.length - 1] ^= 1; // último byte de f1 (f2 está vacío)
  await expect(verifyBackup(asFile(new Blob([bytes])), { sha256 })).rejects.toThrow('"ñandú.txt" de la copia está dañado');
});

test('detecta datos del espacio alterados', async () => {
  const file = await patched(await sample(), 'Tarea uno', 'Tarea dos');
  await expect(verifyBackup(file, { sha256 })).rejects.toThrow('no coinciden con su huella');
});

test('avisa si la copia es de una versión más nueva', async () => {
  const file = await patched(await sample(), '"format":1', '"format":2');
  await expect(verifyBackup(file, { sha256 })).rejects.toThrow('versión más nueva');
});

test('rechaza espacios con forma inválida', async () => {
  await expect(verifyBackup(asFile(await sample({ workspaceJson: '[]' })), { sha256 })).rejects.toThrow('dañada');
  await expect(verifyBackup(asFile(await sample({ workspaceJson: '{"tasks":"no"}' })), { sha256 })).rejects.toThrow('dañada');
  await expect(verifyBackup(asFile(await sample({ workspaceJson: 'no es json' })), { sha256 })).rejects.toThrow('dañada');
});

test('rechaza identificadores de archivo repetidos', async () => {
  const dup = [{ id: 'f1', projectId: '', name: 'a', bytes: bytesOf(1) }, { id: 'f1', projectId: '', name: 'b', bytes: bytesOf(2) }];
  await expect(verifyBackup(asFile(await sample({ files: dup })), { sha256 })).rejects.toThrow('dañada');
});
