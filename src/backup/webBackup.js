// Copias de seguridad de Tramo web: crear, revisar, restaurar y deshacer. Todo el acceso al
// navegador entra por `deps`, así la lógica se prueba sin IndexedDB ni descargas.
import { BACKUP_EXTENSION, BackupError, encodeBackup, readBackupEntry, verifyBackup } from './format';

// Preferencias que viajan en la copia (no el estado de bienvenida ni de novedades).
export const BACKUP_PREFERENCE_KEYS = ['nexo-zoom', 'nexo-theme', 'tramo-font-family', 'foco-custom-accent', 'foco-visible-sections', 'nexo-learning-enabled', 'nexo-pomodoro-enabled', 'foco-pomodoro-tasks-mode', 'nexo-classes-enabled', 'foco-bulk-tasks-enabled', 'foco-goals-enabled', 'tramo-profile'];

const pad = value => String(value).padStart(2, '0');
export function backupFileName(date = new Date()) {
  return `tramo-copia-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${BACKUP_EXTENSION}`;
}
const parseWorkspace = json => { try { return json ? JSON.parse(json) : null; } catch { return null; } };
const count = (workspace, key) => (Array.isArray(workspace?.[key]) ? workspace[key].length : 0);
const notesCount = workspace => (Array.isArray(workspace?.projects) ? workspace.projects.reduce((sum, project) => sum + (Array.isArray(project?.notesList) ? project.notesList.length : 0), 0) : 0);
const summarize = (workspace, files, bytes) => ({ projects: count(workspace, 'projects'), tasks: count(workspace, 'tasks'), ideas: count(workspace, 'ideas'), videos: count(workspace, 'videos'), notes: notesCount(workspace), files, bytes });

// deps: readWorkspaceJson, writeWorkspaceJson, readPreferences, writePreferences, listFileIds,
//       readFile(id), putFile(record), deleteFiles(ids), snapshots{get,put,delete}, flush(), sha256, now, appVersion
export function createWebBackup(deps) {
  const now = deps.now || (() => new Date());
  let pending = null;

  async function create() {
    await deps.flush?.();
    const workspaceJson = (await deps.readWorkspaceJson()) || '{}';
    const files = [];
    for (const id of await deps.listFileIds()) {
      const record = await deps.readFile(id);
      if (record) files.push({ id: record.id, projectId: record.projectId, name: record.name, bytes: record.bytes });
    }
    const blob = await encodeBackup({ workspaceJson, preferences: deps.readPreferences(), files, appVersion: deps.appVersion || '', createdAt: now().toISOString(), sha256: deps.sha256 });
    return { blob, name: backupFileName(now()), summary: summarize(parseWorkspace(workspaceJson), files.length, files.reduce((sum, file) => sum + (file.bytes.byteLength || 0), 0)) };
  }

  // Revisa la copia sin tocar nada y la deja lista para aplicar.
  async function inspect(file) {
    pending = null;
    const verified = await verifyBackup(file, { sha256: deps.sha256 });
    const current = parseWorkspace(await deps.readWorkspaceJson());
    const currentFiles = (await deps.listFileIds()).length;
    pending = { file, verified };
    const { header, workspace } = verified;
    return {
      createdAt: header.createdAt, appVersion: header.appVersion,
      backup: summarize(workspace, header.files.length, header.files.reduce((sum, entry) => sum + entry.size, 0)),
      current: summarize(current, currentFiles, 0)
    };
  }

  function discard() { pending = null; }

  // Aplica la copia revisada. Antes guarda el estado actual para poder deshacer; si algo falla,
  // vuelve todo al estado anterior y no deja rastros de la restauración.
  async function apply() {
    if (!pending) throw new BackupError('Primero elegí y revisá una copia.');
    const { file, verified } = pending;
    await deps.flush?.();
    const previousWorkspace = (await deps.readWorkspaceJson()) ?? null;
    const previousPreferences = deps.readPreferences();
    const existing = new Set(await deps.listFileIds());
    const added = [];
    let workspaceWritten = false;
    try {
      await deps.snapshots.put({ id: 'last', createdAt: now().toISOString(), workspaceJson: previousWorkspace, preferences: previousPreferences, addedFileIds: [] });
    } catch { throw new BackupError('No se pudo guardar un punto de restauración, así que no se cambió nada.'); }
    try {
      for (const entry of verified.header.files) {
        if (existing.has(entry.id)) continue; // los archivos que ya tenés no se pisan ni se borran
        const bytes = await readBackupEntry(file, verified, entry, { sha256: deps.sha256 });
        await deps.putFile({ id: entry.id, projectId: entry.projectId, name: entry.name, size: entry.size, bytes });
        added.push(entry.id);
      }
      await deps.writeWorkspaceJson(verified.header.workspaceJson);
      workspaceWritten = true;
      deps.writePreferences({ ...previousPreferences, ...Object.fromEntries(BACKUP_PREFERENCE_KEYS.map(key => [key, verified.header.preferences?.[key] ?? null])) });
      await deps.snapshots.put({ id: 'last', createdAt: now().toISOString(), workspaceJson: previousWorkspace, preferences: previousPreferences, addedFileIds: added });
    } catch (error) {
      try {
        if (workspaceWritten) { await deps.writeWorkspaceJson(previousWorkspace); deps.writePreferences(previousPreferences); }
        if (added.length) await deps.deleteFiles(added);
        await deps.snapshots.delete('last');
      } catch { /* si el propio regreso falla, el punto de restauración queda guardado para deshacer a mano */ }
      throw error instanceof BackupError ? error : new BackupError('No se pudo restaurar la copia. Tu espacio quedó como estaba.');
    }
    pending = null;
    return { data: verified.workspace, addedFiles: added.length };
  }

  async function undoInfo() {
    const snapshot = await deps.snapshots.get('last');
    return snapshot ? { createdAt: snapshot.createdAt } : null;
  }

  // Vuelve al espacio de antes de la última restauración. Los archivos que no existían antes se quitan.
  async function undo() {
    const snapshot = await deps.snapshots.get('last');
    if (!snapshot) throw new BackupError('No hay una restauración para deshacer.');
    await deps.flush?.();
    await deps.writeWorkspaceJson(snapshot.workspaceJson);
    deps.writePreferences(snapshot.preferences || {});
    if (snapshot.addedFileIds?.length) await deps.deleteFiles(snapshot.addedFileIds);
    await deps.snapshots.delete('last');
    return { data: parseWorkspace(snapshot.workspaceJson) };
  }

  return { create, inspect, discard, apply, undoInfo, undo };
}
