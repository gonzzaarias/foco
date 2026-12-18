// Formato de copia de seguridad de Tramo web (.tramo). Un solo archivo:
//   "TRAMOBK1" | largo del encabezado (4 bytes) | encabezado JSON (UTF-8) | datos de los archivos
// El encabezado lleva el espacio de trabajo como texto con su huella SHA-256 y, por cada archivo
// adjunto, su tamaño, posición y huella. Nada se aplica sin verificar todo esto antes.
export const BACKUP_FORMAT = 1;
export const BACKUP_EXTENSION = '.tramo';
const MAGIC = 'TRAMOBK1';
const PREFIX = MAGIC.length + 4;
const MAX_HEADER_BYTES = 64 * 1024 * 1024;

export class BackupError extends Error {}

const toHex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
export async function defaultSha256(buffer) { return toHex(await window.crypto.subtle.digest('SHA-256', buffer)); }

export function readArrayBuffer(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new BackupError('No se pudo leer la copia.'));
    reader.readAsArrayBuffer(blob);
  });
}
function readText(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new BackupError('No se pudo leer la copia.'));
    reader.readAsText(blob);
  });
}
const textHash = (text, sha256) => readArrayBuffer(new Blob([text])).then(sha256);
const isId = value => typeof value === 'string' && value.length > 0 && value.length <= 200;
const isCount = value => Number.isInteger(value) && value >= 0;

// Arma el archivo. `files`: [{ id, projectId, name, bytes }] con bytes como ArrayBuffer o Uint8Array.
export async function encodeBackup({ workspaceJson, preferences = {}, files = [], appVersion = '', createdAt = new Date().toISOString(), sha256 = defaultSha256 }) {
  const entries = []; const parts = []; let offset = 0;
  for (const file of files) {
    const view = ArrayBuffer.isView(file.bytes) ? file.bytes : new Uint8Array(file.bytes);
    const bytes = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
    entries.push({ id: file.id, projectId: file.projectId || '', name: file.name, size: bytes.byteLength, offset, sha256: await sha256(bytes) });
    parts.push(bytes); offset += bytes.byteLength;
  }
  const header = { format: BACKUP_FORMAT, app: 'Tramo', appVersion, createdAt, workspaceJson, workspaceSha256: await textHash(workspaceJson, sha256), preferences, files: entries, dataLength: offset };
  const headerBlob = new Blob([JSON.stringify(header)]);
  const size = headerBlob.size;
  return new Blob([MAGIC, new Uint8Array([(size >>> 24) & 255, (size >>> 16) & 255, (size >>> 8) & 255, size & 255]), headerBlob, ...parts], { type: 'application/octet-stream' });
}

// Verifica la copia completa sin modificar nada. Devuelve { header, workspace, dataStart }.
export async function verifyBackup(file, { sha256 = defaultSha256 } = {}) {
  const damaged = 'La copia está dañada o incompleta.';
  if (!file || file.size < PREFIX || (await readText(file.slice(0, MAGIC.length))) !== MAGIC) throw new BackupError('Este archivo no es una copia de seguridad de Tramo.');
  const lengthBytes = new Uint8Array(await readArrayBuffer(file.slice(MAGIC.length, PREFIX)));
  const headerSize = ((lengthBytes[0] << 24) >>> 0) + (lengthBytes[1] << 16) + (lengthBytes[2] << 8) + lengthBytes[3];
  if (headerSize > MAX_HEADER_BYTES || PREFIX + headerSize > file.size) throw new BackupError(damaged);
  let header;
  try { header = JSON.parse(await readText(file.slice(PREFIX, PREFIX + headerSize))); } catch { throw new BackupError(damaged); }
  if (!header || typeof header !== 'object') throw new BackupError(damaged);
  if (header.format > BACKUP_FORMAT) throw new BackupError('La copia es de una versión más nueva de Tramo. Actualizá la aplicación para restaurarla.');
  if (header.format !== BACKUP_FORMAT) throw new BackupError(damaged);
  if (typeof header.workspaceJson !== 'string' || !Array.isArray(header.files) || !isCount(header.dataLength)) throw new BackupError(damaged);
  const dataStart = PREFIX + headerSize;
  if (file.size - dataStart !== header.dataLength) throw new BackupError(damaged);
  if (header.workspaceSha256 !== await textHash(header.workspaceJson, sha256)) throw new BackupError('Los datos de la copia no coinciden con su huella: está dañada.');
  let workspace;
  try { workspace = JSON.parse(header.workspaceJson); } catch { throw new BackupError(damaged); }
  if (!workspace || typeof workspace !== 'object' || Array.isArray(workspace)) throw new BackupError(damaged);
  for (const key of ['projects', 'tasks', 'ideas', 'videos', 'videoFolders', 'learningEntries', 'focusBlocks', 'goals']) {
    if (workspace[key] !== undefined && !Array.isArray(workspace[key])) throw new BackupError(damaged);
  }
  const seen = new Set();
  for (const entry of header.files) {
    if (!entry || !isId(entry.id) || seen.has(entry.id) || typeof entry.name !== 'string' || !isCount(entry.size) || !isCount(entry.offset) || entry.offset + entry.size > header.dataLength || typeof entry.sha256 !== 'string') throw new BackupError(damaged);
    seen.add(entry.id);
    const actual = await sha256(await readArrayBuffer(file.slice(dataStart + entry.offset, dataStart + entry.offset + entry.size)));
    if (actual !== entry.sha256) throw new BackupError(`El archivo "${entry.name}" de la copia está dañado.`);
  }
  return { header, workspace, dataStart };
}

// Lee un archivo adjunto de la copia y vuelve a comprobar su huella justo antes de usarlo.
export async function readBackupEntry(file, verified, entry, { sha256 = defaultSha256 } = {}) {
  const start = verified.dataStart + entry.offset;
  const bytes = await readArrayBuffer(file.slice(start, start + entry.size));
  if (await sha256(bytes) !== entry.sha256) throw new BackupError(`El archivo "${entry.name}" de la copia está dañado.`);
  return bytes;
}
