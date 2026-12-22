const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const MAX_JSON = 10 * 1024 * 1024;
const MAX_FILE = 50 * 1024 * 1024;
const MAX_THUMBNAIL = 512 * 1024;
const empty = () => ({ name: '', projects: [], tasks: [], ideas: [], learningEntries: [], videoFolders: [], videos: [] });
const clone = value => JSON.parse(JSON.stringify(value));
const isText = (v, max, allowEmpty = true) => typeof v === 'string' && v.length <= max && (allowEmpty || Boolean(v.trim()));
const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const isDateKey = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const taskPriorities = new Set(['high', 'medium', 'low', 'none']);
const fail = () => { throw new Error('Los datos no tienen un formato válido.'); };
function validateWorkspace(data) {
  if (!data || !isText(data.name, 40) || !Array.isArray(data.projects) || !Array.isArray(data.tasks) || !Array.isArray(data.ideas) || data.projects.length > 5000 || data.tasks.length > 30000 || data.ideas.length > 10000 || (data.learningEntries !== undefined && (!Array.isArray(data.learningEntries) || data.learningEntries.length > 10000)) || (data.focusBlocks !== undefined && (!Array.isArray(data.focusBlocks) || data.focusBlocks.length > 30000)) || (data.pomodoroSettings !== undefined && (!data.pomodoroSettings || typeof data.pomodoroSettings !== 'object' || Array.isArray(data.pomodoroSettings))) || (data.videoFolders !== undefined && (!Array.isArray(data.videoFolders) || data.videoFolders.length > 5000)) || (data.videos !== undefined && (!Array.isArray(data.videos) || data.videos.length > 10000))) fail();
  const ids = new Set();
  const unique = item => { if (!item || !isId(item.id) || ids.has(item.id)) fail(); ids.add(item.id); };
  const parents = new Map();
  for (const p of data.projects) {
    unique(p);
    if (!isText(p.name, 60, false) || !isText(p.description, 150) || !isText(p.notes, 1000000) || !['sage', 'peach', 'lavender', 'sand'].includes(p.color) || !Array.isArray(p.links)) fail();
    parents.set(p.id, p.parentId || null);
    for (const l of p.links) {
      unique(l);
      if (!isText(l.title, 100, false) || !isText(l.url, 4096, false)) fail();
      let url; try { url = new URL(l.url); } catch { fail(); }
      if (!['http:', 'https:'].includes(url.protocol)) fail();
    }
  }
  for (const p of data.projects) {
    let current = p.id; const seen = new Set();
    while (current) { if (seen.has(current) || !parents.has(current)) fail(); seen.add(current); current = parents.get(current); }
  }
  for (const t of data.tasks) {
    unique(t);
    if (!isText(t.title, 200, false) || typeof t.done !== 'boolean' || (t.projectId !== '' && !parents.has(t.projectId)) || typeof t.date !== 'string' || (t.date !== '' && (!/^\d{4}-\d{2}-\d{2}$/.test(t.date) || Number.isNaN(Date.parse(t.date)) || new Date(t.date).toISOString().slice(0, 10) !== t.date))) fail();
    if (t.durationMinutes !== undefined && (!Number.isInteger(t.durationMinutes) || t.durationMinutes < 0 || t.durationMinutes > 1440)) fail();
    if (t.priority !== undefined && !taskPriorities.has(t.priority)) fail();
    const hasClassMetadata = t.classSeriesId !== undefined || t.classSeriesName !== undefined || t.classNumber !== undefined;
    if (hasClassMetadata && (!isId(t.classSeriesId) || !isText(t.classSeriesName, 200, false) || !Number.isInteger(t.classNumber) || t.classNumber < 1 || t.classNumber > 50)) fail();
  }
  for (const idea of data.ideas) { unique(idea); if (!isText(idea.text, 4000, false)) fail(); }
  for (const entry of data.learningEntries || []) {
    unique(entry);
    if (!isText(entry.text, 4000, false) || !isDateKey(entry.createdAt) || typeof entry.completed !== 'boolean') fail();
    if (entry.completed ? !isDateKey(entry.completedAt) : (entry.completedAt !== undefined && entry.completedAt !== '')) fail();
  }
  if (data.pomodoroSettings !== undefined) {
    const settings = data.pomodoroSettings;
    if (!['normal', 'blocks', 'tasks'].includes(settings.mode) || !Number.isInteger(settings.focusMinutes) || settings.focusMinutes < 1 || settings.focusMinutes > 1440 || !Number.isInteger(settings.breakMinutes) || settings.breakMinutes < 1 || settings.breakMinutes > 1440 || (settings.blockCount !== undefined && (!Number.isInteger(settings.blockCount) || settings.blockCount < 1 || settings.blockCount > 20))) fail();
  }
  // Metas (sprints): un rango de fechas con nombre; el inicio nunca es posterior al fin.
  if (data.goals !== undefined && (!Array.isArray(data.goals) || data.goals.length > 1000)) fail();
  for (const goal of data.goals || []) {
    unique(goal);
    if (!isText(goal.name, 60, false) || !isDateKey(goal.start) || !isDateKey(goal.end) || goal.start > goal.end) fail();
  }
  for (const block of data.focusBlocks || []) {
    unique(block);
    if (!isText(block.title, 200, false) || !isText(block.note || '', 1000) || !isDateKey(block.date) || typeof block.done !== 'boolean' || (block.priority !== undefined && !taskPriorities.has(block.priority))) fail();
  }
  const videoFolderIds = new Set();
  const videoFolderNames = new Set();
  for (const folder of data.videoFolders || []) {
    unique(folder);
    const normalizedName = typeof folder.name === 'string' ? folder.name.trim().toLocaleLowerCase() : '';
    if (!isText(folder.name, 60, false) || videoFolderNames.has(normalizedName)) fail();
    videoFolderIds.add(folder.id);
    videoFolderNames.add(normalizedName);
  }
  for (const video of data.videos || []) {
    unique(video);
    if (!isText(video.title, 100, false) || (video.localFileId ? (!isId(video.localFileId) || !isId(video.projectId) || !isText(video.fileName, 255, false) || (video.url !== undefined && video.url !== '')) : !isText(video.url, 4096, false))) fail();
    if (video.folderId !== undefined && video.folderId !== '' && !videoFolderIds.has(video.folderId)) fail();
    if (video.watched !== undefined && typeof video.watched !== 'boolean') fail();
    if (video.note !== undefined && !isText(video.note, 4000)) fail();
    if (video.channel !== undefined && !isText(video.channel, 100)) fail();
    if (video.duration !== undefined && (!Number.isInteger(video.duration) || video.duration < 1 || video.duration > 172800)) fail();
    if (!video.localFileId) {
      let url; try { url = new URL(video.url); } catch { fail(); }
      if (!['http:', 'https:'].includes(url.protocol)) fail();
    }
    if (video.thumbnail !== undefined) {
      if (typeof video.thumbnail !== 'string') fail();
      const match = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(video.thumbnail);
      if (!match) fail();
      const bytes = Buffer.from(match[1], 'base64');
      if (bytes.length > MAX_THUMBNAIL || bytes.toString('base64') !== match[1]) fail();
    }
  }
  if (Buffer.byteLength(JSON.stringify(data)) > MAX_JSON) throw new Error('El espacio de notas y tareas supera los 10 MB.');
  return data;
}
function validateDatabase(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.files) || data.files.length > 10000) fail();
  validateWorkspace(data.workspace);
  const ids = new Set();
  for (const f of data.files) {
    if (!f || !isId(f.id) || ids.has(f.id) || !data.workspace.projects.some(p => p.id === f.projectId) || !isText(f.name, 255, false) || path.basename(f.name) !== f.name || /[\\/]/.test(f.name) || !Number.isInteger(f.size) || f.size < 0 || f.size > MAX_FILE || !/^[a-f0-9]{64}$/.test(f.hash)) fail();
    ids.add(f.id);
  }
  const fileMap = new Map(data.files.map(file => [file.id, file]));
  for (const video of data.workspace.videos || []) {
    if (video.localFileId) {
      const file = fileMap.get(video.localFileId);
      if (!file || file.projectId !== video.projectId || file.name !== video.fileName || !data.workspace.projects.some(project => project.id === video.projectId)) fail();
    }
  }
  return data;
}
function parseDatabase(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_JSON) fail();
  return validateDatabase(JSON.parse(fs.readFileSync(file, 'utf8')));
}
function atomicWrite(file, contents) {
  const temp = `${file}.${randomUUID()}.tmp`;
  let fd;
  try {
    fd = fs.openSync(temp, 'wx', 0o600);
    fs.writeFileSync(fd, contents); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
    fs.renameSync(temp, file);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
class Store {
  constructor(root) {
    this.root = root;
    this.file = path.join(root, 'workspace.json');
    this.previous = path.join(root, 'workspace.previous.json');
    this.assets = path.join(root, 'attachments');
    this.state = { version: 1, workspace: empty(), files: [] };
    this.warning = ''; this.readOnly = false;
    try {
      fs.mkdirSync(this.assets, { recursive: true });
      if (fs.existsSync(this.file)) {
        try { this.state = parseDatabase(this.file); }
        catch {
          this.state = parseDatabase(this.previous);
          fs.copyFileSync(this.file, path.join(root, `workspace-damaged-${randomUUID()}.json`));
          this.warning = 'Se recuperó la versión anterior del espacio. Revisá los últimos cambios y creá una copia de seguridad.';
        }
      } else if (fs.existsSync(this.previous)) { this.state = parseDatabase(this.previous); this.warning = 'Se recuperó la versión anterior del espacio.'; }
    } catch {
      this.readOnly = true;
      this.warning = 'No se pudieron leer los datos locales. No se sobrescribirá ningún archivo. Podés restaurar una copia desde Configuración.';
    }
    this.snapshot = JSON.stringify(this.state);
  }
  readWorkspace() { return { data: clone(this.state.workspace), error: this.warning, readOnly: this.readOnly }; }
  persist(next, restoring = false) {
    if (this.readOnly && !restoring) throw new Error('El espacio está en modo de solo lectura. Restaurá una copia de seguridad.');
    validateDatabase(next);
    const encoded = JSON.stringify(next);
    if (encoded === this.snapshot && fs.existsSync(this.file) && !restoring) return;
    if (Buffer.byteLength(encoded) > MAX_JSON) throw new Error('El espacio supera el límite de 10 MB de notas y tareas.');
    // Keep a validated prior snapshot; never replace a good backup with damaged bytes.
    atomicWrite(this.previous, this.snapshot);
    atomicWrite(this.file, encoded);
    this.state = clone(next); this.snapshot = encoded; this.readOnly = false;
  }
  saveWorkspace(workspace) { this.persist({ ...this.state, workspace }); }
  deleteProject(projectId) {
    if (!this.state.workspace.projects.some(project => project.id === projectId)) throw new Error('La carpeta no existe.');
    const removed = new Set([projectId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const project of this.state.workspace.projects) {
        if (project.parentId && removed.has(project.parentId) && !removed.has(project.id)) { removed.add(project.id); changed = true; }
      }
    }
    const backup = this.createBackup(path.join(this.root, 'before-delete'));
    const workspace = {
      ...this.state.workspace,
      projects: this.state.workspace.projects.filter(project => !removed.has(project.id)),
      tasks: this.state.workspace.tasks.filter(task => !removed.has(task.projectId)),
    };
    const files = this.state.files.filter(file => !removed.has(file.projectId));
    const removedFileIds = new Set(this.state.files.filter(file => removed.has(file.projectId)).map(file => file.id));
    workspace.videos = (workspace.videos || []).filter(video => !video.localFileId || !removedFileIds.has(video.localFileId));
    this.persist({ ...this.state, workspace, files });
    return { workspace: clone(workspace), backup };
  }
  listFiles(projectId) { return clone(this.state.files.filter(f => f.projectId === projectId)); }
  importFiles(projectId, paths) {
    if (!this.state.workspace.projects.some(p => p.id === projectId)) throw new Error('La carpeta no existe o no se pudo guardar.');
    if (!Array.isArray(paths) || paths.length > 100) throw new Error('Seleccioná hasta 100 archivos por vez.');
    const files = [];
    for (const source of paths) {
      const stat = fs.lstatSync(source);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_FILE) throw new Error('Cada archivo debe ser un archivo regular de hasta 50 MB.');
      const bytes = fs.readFileSync(source);
      if (bytes.length > MAX_FILE) throw new Error('El archivo supera los 50 MB.');
      const digest = hash(bytes); const target = path.join(this.assets, digest);
      if (fs.existsSync(target)) { if (hash(fs.readFileSync(target)) !== digest) throw new Error('Un archivo guardado está dañado. Restaurá una copia de seguridad.'); }
      else atomicWrite(target, bytes);
      files.push({ id: randomUUID(), projectId, name: path.basename(source), size: bytes.length, hash: digest });
    }
    this.persist({ ...this.state, files: [...this.state.files, ...files] });
    return this.listFiles(projectId);
  }
  importBuffers(projectId, entries) {
    if (!this.state.workspace.projects.some(project => project.id === projectId)) throw new Error('La carpeta no existe o no se pudo guardar.');
    if (!Array.isArray(entries) || entries.length < 1 || entries.length > 100) throw new Error('Seleccioná hasta 100 archivos por vez.');
    let batchSize = 0;
    const files = entries.map(entry => {
      if (!entry || typeof entry.name !== 'string' || !entry.name.trim() || entry.name.length > 255 || path.basename(entry.name) !== entry.name || /[\\/]/.test(entry.name)) throw new Error('El nombre de uno de los archivos no es válido.');
      if (!(entry.bytes instanceof Uint8Array) && !Buffer.isBuffer(entry.bytes)) throw new Error('No se pudo leer uno de los archivos.');
      const bytes = Buffer.from(entry.bytes);
      if (bytes.length > MAX_FILE) throw new Error('Cada archivo debe pesar hasta 50 MB.');
      batchSize += bytes.length;
      if (batchSize > 100 * 1024 * 1024) throw new Error('El total no puede superar los 100 MB por operación.');
      const digest = hash(bytes); const target = path.join(this.assets, digest);
      if (fs.existsSync(target)) { if (hash(fs.readFileSync(target)) !== digest) throw new Error('Un archivo guardado está dañado. Restaurá una copia de seguridad.'); }
      else atomicWrite(target, bytes);
      return { id: randomUUID(), projectId, name: entry.name.trim(), size: bytes.length, hash: digest };
    });
    this.persist({ ...this.state, files: [...this.state.files, ...files] });
    return this.listFiles(projectId);
  }
  getFile(id) { const file = this.state.files.find(f => f.id === id); if (!file) throw new Error('No se encontró el archivo.'); return clone(file); }
  verifiedBytes(file, directory = this.assets) {
    const target = path.join(directory, file.hash);
    const stat = fs.lstatSync(target);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== file.size || stat.size > MAX_FILE) throw new Error('Un archivo falta o está dañado.');
    const bytes = fs.readFileSync(target);
    if (hash(bytes) !== file.hash) throw new Error('Un archivo está dañado: su contenido no coincide con el guardado.');
    return bytes;
  }
  readFileBytes(id) { return this.verifiedBytes(this.getFile(id)); }
  exportFile(id, destination) {
    const resolved = path.resolve(destination);
    if (resolved === this.root || resolved.startsWith(this.root + path.sep)) throw new Error('Elegí una carpeta fuera de los datos internos de Tramo.');
    atomicWrite(resolved, this.verifiedBytes(this.getFile(id)));
  }
  createBackup(parent) {
    if (this.readOnly) throw new Error('Restaurá una copia válida antes de crear una nueva.');
    const directory = path.join(parent, `Tramo-copia-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}`);
    fs.mkdirSync(path.join(directory, 'attachments'), { recursive: true });
    for (const f of this.state.files) {
      const target = path.join(directory, 'attachments', f.hash);
      if (!fs.existsSync(target)) atomicWrite(target, this.verifiedBytes(f));
    }
    // The manifest is written last: an interrupted copy is never a valid backup.
    atomicWrite(path.join(directory, 'workspace.json'), this.snapshot);
    return directory;
  }
  restoreBackup(directory) {
    const incoming = parseDatabase(path.join(directory, 'workspace.json'));
    const assets = path.join(directory, 'attachments');
    // Validate the complete backup before changing the active manifest.
    for (const f of incoming.files) this.verifiedBytes(f, assets);
    for (const f of incoming.files) {
      const destination = path.join(this.assets, f.hash);
      if (fs.existsSync(destination)) this.verifiedBytes(f);
      else atomicWrite(destination, this.verifiedBytes(f, assets));
    }
    let previousBackup = null;
    if (!this.readOnly) previousBackup = this.createBackup(path.join(this.root, 'before-restore'));
    this.persist(incoming, true); this.warning = '';
    return { data: clone(incoming.workspace), previousBackup };
  }
}
module.exports = { Store, empty, validateWorkspace, validateDatabase, atomicWrite };
