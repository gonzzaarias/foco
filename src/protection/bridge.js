// Versión de los métodos del puente web (window.nexo) para cuando la protección está activa.
// Con la protección activa NADA se escribe sin cifrar: el espacio de trabajo vive en el almacén cifrado, los adjuntos
// protegidos se cifran (nombre y contenido) y las copias de seguridad .tramo quedan deshabilitadas hasta que se cifren (pendiente).
export const BACKUP_DISABLED = 'Mientras la protección de secciones está activa no se pueden crear ni restaurar copias de seguridad: todavía no se cifran. Quedan pendientes para una próxima versión.';

export function createVaultBridge({ space, files, downloadBlob, newId = () => crypto.randomUUID() }) {
  const workspace = () => space.currentWorkspace() || {};
  const projectsAreProtected = () => (workspace().protection?.collections || []).includes('projects');
  const toMeta = ({ bytes, ...rest }) => rest;
  const failure = (error, fallback) => ({ ok: false, error: error?.message || fallback });
  const lockedMessage = 'Desbloqueá el contenido protegido para abrir sus archivos.';

  return {
    readWorkspace: () => ({ data: space.currentWorkspace(), error: '', readOnly: false }),
    saveWorkspace: () => ({ ok: true }), // el guardado lo hace el almacenamiento cifrado; nunca se escribe sin cifrar
    async listFiles(projectId) {
      try {
        const out = [];
        for (const meta of (await files.listMeta()).filter(item => item.projectId === projectId)) {
          if (meta.sealed && !space.fileSession()) continue; // bloqueado: ni siquiera se listan
          const record = await files.get(meta.id, space.fileSession());
          if (record) out.push(toMeta(record));
        }
        return { ok: true, value: out };
      } catch (error) { return failure(error, 'No se pudieron leer los archivos.'); }
    },
    async importDroppedFiles(projectId, entries) {
      try {
        if (!(workspace().projects || []).some(project => project.id === projectId)) throw new Error('La carpeta no existe.');
        const sealed = projectsAreProtected();
        if (sealed && !space.fileSession()) throw new Error(lockedMessage);
        for (const entry of entries) {
          const bytes = entry.bytes;
          const record = { id: newId(), projectId, name: entry.name, size: bytes.byteLength, bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
          await files.put(record, { sealed, session: space.fileSession() });
        }
        return this.listFiles(projectId);
      } catch (error) { return failure(error, 'No se pudieron guardar los archivos.'); }
    },
    async exportFile(id) {
      try {
        const file = await files.get(id, space.fileSession());
        if (!file) throw new Error('El archivo ya no está disponible.');
        downloadBlob(new Blob([file.bytes]), file.name);
        return { ok: true, value: file.name };
      } catch (error) { return failure(error, error?.code === 'locked' ? lockedMessage : 'No se pudo exportar el archivo.'); }
    },
    async readFile(id) {
      try {
        const file = await files.get(id, space.fileSession());
        if (!file) throw new Error('El archivo ya no está disponible.');
        return { ok: true, value: new Uint8Array(file.bytes) };
      } catch (error) { return failure(error, 'No se pudo leer el archivo.'); }
    },
    async deleteProject(projectId) {
      try {
        const data = workspace();
        const removed = new Set([projectId]);
        let changed = true;
        while (changed) { changed = false; for (const project of data.projects || []) if (removed.has(project.parentId) && !removed.has(project.id)) { removed.add(project.id); changed = true; } }
        const doomed = (await files.listMeta()).filter(file => removed.has(file.projectId)).map(file => file.id);
        const next = {
          ...data,
          projects: (data.projects || []).filter(project => !removed.has(project.id)),
          tasks: (data.tasks || []).filter(task => !removed.has(task.projectId)),
          videos: (data.videos || []).filter(video => !removed.has(video.projectId))
        };
        for (const id of doomed) await files.remove(id);
        return { ok: true, value: { workspace: next } }; // la aplicación lo toma y el almacenamiento cifrado lo guarda
      } catch (error) { return failure(error, 'No se pudo eliminar la carpeta.'); }
    },
    async createBackup() { return { ok: false, error: BACKUP_DISABLED }; },
    async inspectBackup() { return { ok: false, error: BACKUP_DISABLED }; },
    async applyBackup() { return { ok: false, error: BACKUP_DISABLED }; },
    async undoRestore() { return { ok: false, error: BACKUP_DISABLED }; },
    async restoreUndoInfo() { return { ok: true, value: null }; },
    discardBackup() { return { ok: true, value: true }; }
  };
}
