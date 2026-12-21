// Adaptador del modo navegador. Electron sigue usando el puente seguro del preload.
import { defaultSha256 } from './backup/format';
import { BACKUP_PREFERENCE_KEYS, createWebBackup } from './backup/webBackup';
import { APP_VERSION } from './release';
import { workspaceStorage } from './storage';
import { protectedFiles, protectedSpace } from './protection';
import { createVaultBridge } from './protection/bridge';
const DATA_KEY = 'tramo-web-workspace-v1';
const DB_NAME = 'tramo-web-files';
const STORE_NAME = 'files';

function openFilesDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudo abrir el almacenamiento de archivos.'));
  });
}

async function withFilesStore(mode, action) {
  const db = await openFilesDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('No se pudieron leer los archivos.'));
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => { db.close(); reject(transaction.error); };
  });
}

const SNAPSHOT_DB = 'tramo-web-backups';
const SNAPSHOT_STORE = 'snapshots';
function snapshotRequest(mode, action) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(SNAPSHOT_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(SNAPSHOT_STORE, { keyPath: 'id' });
    open.onerror = () => reject(open.error || new Error('No se pudo abrir el almacenamiento de copias.'));
    open.onsuccess = () => {
      const db = open.result;
      const transaction = db.transaction(SNAPSHOT_STORE, mode);
      const request = action(transaction.objectStore(SNAPSHOT_STORE));
      transaction.oncomplete = () => { db.close(); resolve(request.result); };
      transaction.onerror = () => { db.close(); reject(transaction.error); };
    };
  });
}

function pickBackupFile() {
  return new Promise(resolve => {
    const picker = document.createElement('input'); picker.type = 'file'; picker.accept = '.tramo';
    picker.onchange = () => resolve(picker.files?.[0] || null);
    picker.oncancel = () => resolve(null);
    picker.click();
  });
}

let webBackup = null;
function backup() {
  if (webBackup) return webBackup;
  webBackup = createWebBackup({
    appVersion: APP_VERSION,
    sha256: defaultSha256,
    flush: () => workspaceStorage.flush(),
    readWorkspaceJson: () => localStorage.getItem(DATA_KEY),
    writeWorkspaceJson: json => { if (json === null || json === undefined) localStorage.removeItem(DATA_KEY); else localStorage.setItem(DATA_KEY, json); },
    readPreferences: () => Object.fromEntries(BACKUP_PREFERENCE_KEYS.map(key => [key, localStorage.getItem(key)])),
    writePreferences: values => { for (const [key, value] of Object.entries(values)) { if (value === null || value === undefined) localStorage.removeItem(key); else localStorage.setItem(key, value); } },
    listFileIds: () => withFilesStore('readonly', store => store.getAllKeys()),
    readFile: id => withFilesStore('readonly', store => store.get(id)),
    putFile: async record => {
      const db = await openFilesDb();
      try { await new Promise((resolve, reject) => { const tx = db.transaction(STORE_NAME, 'readwrite'); tx.objectStore(STORE_NAME).put(record); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); }
      finally { db.close(); }
    },
    deleteFiles: async ids => {
      const db = await openFilesDb();
      try { await new Promise((resolve, reject) => { const tx = db.transaction(STORE_NAME, 'readwrite'); ids.forEach(id => tx.objectStore(STORE_NAME).delete(id)); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); }); }
      finally { db.close(); }
    },
    snapshots: {
      get: id => snapshotRequest('readonly', store => store.get(id)),
      put: record => snapshotRequest('readwrite', store => store.put(record)),
      delete: id => snapshotRequest('readwrite', store => store.delete(id))
    }
  });
  return webBackup;
}
const backupFailure = (error, fallback) => ({ ok: false, error: error?.message || fallback });

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

if (!window.nexo) {
  let captureStream = null;
  window.nexo = {
    isWeb: true,
    readWorkspace() {
      try { return { data: JSON.parse(localStorage.getItem(DATA_KEY) || '{}'), error: '', readOnly: false }; }
      catch { return { data: null, error: 'No se pudieron leer los datos guardados en este navegador.', readOnly: true }; }
    },
    saveWorkspace(data) {
      try { localStorage.setItem(DATA_KEY, JSON.stringify(data)); return { ok: true }; }
      catch { return { ok: false, error: 'El navegador no tiene espacio disponible para guardar más datos.' }; }
    },
    async openManual() { window.open(new URL('/descargar/Manual-Tramo.pdf', window.location.origin).href, '_blank', 'noopener'); return { ok: true, value: true }; },
    async listFiles(projectId) {
      try { const rows = await withFilesStore('readonly', store => store.getAll()); return { ok: true, value: rows.filter(row => row.projectId === projectId).map(({ bytes, ...file }) => file) }; }
      catch (error) { return { ok: false, error: error.message }; }
    },
    async importFiles(projectId) {
      return new Promise(resolve => {
        const picker = document.createElement('input'); picker.type = 'file'; picker.multiple = true;
        picker.onchange = async () => {
          if (!picker.files?.length) return resolve({ ok: true, value: null });
          const entries = await Promise.all(Array.from(picker.files).map(async file => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
          resolve(this.importDroppedFiles(projectId, entries));
        };
        picker.click();
      });
    },
    async importDroppedFiles(projectId, entries) {
      try {
        const existing = this.readWorkspace().data?.projects || [];
        if (!existing.some(project => project.id === projectId)) throw new Error('La carpeta no existe.');
        const all = await withFilesStore('readonly', store => store.getAll());
        const records = entries.map(entry => ({ id: crypto.randomUUID(), projectId, name: entry.name, size: entry.bytes.byteLength, bytes: entry.bytes.buffer.slice(entry.bytes.byteOffset, entry.bytes.byteOffset + entry.bytes.byteLength) }));
        const db = await openFilesDb();
        await new Promise((resolve, reject) => {
          const transaction = db.transaction(STORE_NAME, 'readwrite');
          records.forEach(record => transaction.objectStore(STORE_NAME).put(record));
          transaction.oncomplete = resolve; transaction.onerror = () => reject(transaction.error);
        });
        db.close();
        return { ok: true, value: [...all.filter(row => row.projectId === projectId), ...records].map(({ bytes, ...file }) => file) };
      } catch (error) { return { ok: false, error: error.message || 'No se pudieron guardar los archivos.' }; }
    },
    async exportFile(id) {
      try { const file = await withFilesStore('readonly', store => store.get(id)); if (!file) throw new Error('El archivo ya no está disponible.'); downloadBlob(new Blob([file.bytes]), file.name); return { ok: true, value: true }; }
      catch (error) { return { ok: false, error: error.message }; }
    },
    async readFile(id) {
      try { const file = await withFilesStore('readonly', store => store.get(id)); if (!file) throw new Error('El archivo ya no está disponible.'); return { ok: true, value: new Uint8Array(file.bytes) }; }
      catch (error) { return { ok: false, error: error.message }; }
    },
    async listCaptureSources() {
      try {
        captureStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        const track = captureStream.getVideoTracks()[0];
        return { ok: true, value: [{ id: 'browser-screen', name: track?.label || 'Pantalla seleccionada', type: 'Pantalla' }] };
      } catch (error) { return { ok: false, error: error.name === 'NotAllowedError' ? 'No se seleccionó una pantalla para capturar.' : 'El navegador no pudo compartir la pantalla.' }; }
    },
    async captureScreenSource(id) {
      try {
        if (id !== 'browser-screen' || !captureStream) throw new Error('Volvé a elegir la pantalla que querés capturar.');
        const video = document.createElement('video'); video.srcObject = captureStream; await video.play();
        const canvas = document.createElement('canvas'); canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0); captureStream.getTracks().forEach(track => track.stop()); captureStream = null;
        return { ok: true, value: { image: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height } };
      } catch (error) { captureStream?.getTracks().forEach(track => track.stop()); captureStream = null; return { ok: false, error: error.message || 'No se pudo capturar la pantalla.' }; }
    },
    async deleteProject(projectId) {
      try {
        const data = this.readWorkspace().data || {};
        const removed = new Set([projectId]);
        let changed = true;
        while (changed) { changed = false; for (const project of data.projects || []) if (removed.has(project.parentId) && !removed.has(project.id)) { removed.add(project.id); changed = true; } }
        const files = await withFilesStore('readonly', store => store.getAll());
        const deletedFileIds = new Set(files.filter(file => removed.has(file.projectId)).map(file => file.id));
        const workspace = { ...data, projects: (data.projects || []).filter(project => !removed.has(project.id)), tasks: (data.tasks || []).filter(task => !removed.has(task.projectId)), videos: (data.videos || []).filter(video => !video.localFileId || !deletedFileIds.has(video.localFileId)) };
        this.saveWorkspace(workspace);
        const db = await openFilesDb();
        await new Promise(resolve => { const tx = db.transaction(STORE_NAME, 'readwrite'); deletedFileIds.forEach(id => tx.objectStore(STORE_NAME).delete(id)); tx.oncomplete = resolve; tx.onerror = resolve; });
        db.close();
        return { ok: true, value: { workspace } };
      } catch (error) { return { ok: false, error: error.message || 'No se pudo eliminar la carpeta.' }; }
    },
    async readClipboardText() {
      try { return { ok: true, value: await navigator.clipboard.readText() }; }
      catch { return { ok: false, error: 'El navegador no permitió leer el portapapeles.' }; }
    },
    async copyLink(url) {
      try { await navigator.clipboard.writeText(url); return { ok: true, value: true }; }
      catch { return { ok: false, error: 'El navegador no permitió copiar el enlace.' }; }
    },
    async openExternal(url) { window.open(url, '_blank', 'noopener,noreferrer'); return { ok: true, value: true }; },
    // Copias de seguridad (.tramo): se crean, se revisan antes de restaurar y se pueden deshacer.
    async createBackup() {
      try { const { blob, name } = await backup().create(); downloadBlob(blob, name); return { ok: true, value: name }; }
      catch (error) { return backupFailure(error, 'No se pudo crear la copia de seguridad.'); }
    },
    async inspectBackup() {
      try { const file = await pickBackupFile(); if (!file) return { ok: true, value: null }; return { ok: true, value: await backup().inspect(file) }; }
      catch (error) { return backupFailure(error, 'No se pudo revisar la copia.'); }
    },
    discardBackup() { backup().discard(); return { ok: true, value: true }; },
    async applyBackup() {
      try { return { ok: true, value: await backup().apply() }; }
      catch (error) { return backupFailure(error, 'No se pudo restaurar la copia.'); }
    },
    async restoreUndoInfo() {
      try { return { ok: true, value: await backup().undoInfo() }; }
      catch { return { ok: true, value: null }; }
    },
    async undoRestore() {
      try { return { ok: true, value: await backup().undo() }; }
      catch (error) { return backupFailure(error, 'No se pudo deshacer la restauración.'); }
    },
    async openPomodoroMini() { return { ok: false, error: 'La ventana compacta está disponible en Tramo Offline.' }; },
    async closePomodoroMini() { return { ok: true, value: true }; },
    updatePomodoroMini() {},
    onPomodoroToggle() { return () => {}; },
    onPomodoroMiniClosed() { return () => {}; },
    onPomodoroMiniState() { return () => {}; },
  };
  // Con la protección activa, estos métodos usan el almacenamiento cifrado: nada se escribe sin cifrar.
  const vaultBridge = createVaultBridge({ space: protectedSpace, files: protectedFiles, downloadBlob });
  for (const name of Object.keys(vaultBridge)) {
    const original = window.nexo[name];
    window.nexo[name] = function routed(...args) { return protectedSpace.isActive() ? vaultBridge[name].apply(window.nexo, args) : original.apply(this, args); };
  }
}
