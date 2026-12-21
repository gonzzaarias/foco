// Modelo de dominios: qué parte del espacio de trabajo es "general" y cuál es "protegida".
// Función pura: no guarda nada ni conoce la interfaz.
//
// Regla de propagación (R1): un registro es protegido si pertenece a una colección protegida
// o si depende de otro registro protegido. Así una relación entre colecciones no puede filtrar datos:
//   - las tareas, las notas, los enlaces y los archivos de un proyecto protegido son protegidos;
//   - un bloque de Pomodoro creado desde una tarea protegida es protegido;
//   - un video guardado dentro de un proyecto protegido es protegido, aunque "Videos" no lo esté;
//   - el archivo de un video protegido es protegido, aunque su proyecto no lo esté.
// Las metas del calendario no dependen de ningún proyecto (verificado: no tienen projectId) y son generales.

export const COLLECTIONS = ['projects', 'ideas', 'videos', 'learning'];
export const COLLECTION_LABELS = { projects: 'Proyectos', ideas: 'Ideas', videos: 'Videos', learning: 'Aprendizaje' };

// Campos del espacio que se reparten entre los dos grupos (el resto es siempre general).
export const PARTITIONED_FIELDS = ['projects', 'tasks', 'focusBlocks', 'ideas', 'videos', 'videoFolders', 'learningEntries'];

// De qué colección elegible depende cada tipo de registro (para las marcas de eliminado).
const OWNER = { projects: 'projects', tasks: 'projects', focusBlocks: 'projects', ideas: 'ideas', videos: 'videos', videoFolders: 'videos', learningEntries: 'learning' };

export function normalizeCollections(collections) {
  return COLLECTIONS.filter(name => Array.isArray(collections) && collections.includes(name));
}

const list = value => (Array.isArray(value) ? value : []);
const hasId = record => record && typeof record === 'object' && typeof record.id === 'string';

// Identificadores protegidos de cada tipo, con la propagación aplicada. `fileRecords` son los adjuntos ({ id, projectId }).
export function protectedIds(workspace, collections, fileRecords = []) {
  const chosen = new Set(normalizeCollections(collections));
  const data = workspace || {};
  const ids = field => new Set(list(data[field]).filter(hasId).map(record => record.id));
  const out = { projects: new Set(), tasks: new Set(), focusBlocks: new Set(), ideas: new Set(), videos: new Set(), videoFolders: new Set(), learningEntries: new Set(), files: new Set() };
  if (chosen.has('projects')) out.projects = ids('projects');
  out.tasks = new Set(list(data.tasks).filter(task => hasId(task) && out.projects.has(task.projectId)).map(task => task.id));
  out.focusBlocks = new Set(list(data.focusBlocks).filter(block => hasId(block) && block.taskId && out.tasks.has(block.taskId)).map(block => block.id));
  if (chosen.has('ideas')) out.ideas = ids('ideas');
  if (chosen.has('videos')) { out.videos = ids('videos'); out.videoFolders = ids('videoFolders'); }
  for (const video of list(data.videos)) if (hasId(video) && out.projects.has(video.projectId)) out.videos.add(video.id);
  if (chosen.has('learning')) out.learningEntries = ids('learningEntries');
  const protectedFileOfVideo = new Set(list(data.videos).filter(video => hasId(video) && out.videos.has(video.id) && video.localFileId).map(video => video.localFileId));
  for (const file of list(fileRecords)) if (file && (out.projects.has(file.projectId) || protectedFileOfVideo.has(file.id))) out.files.add(file.id);
  return out;
}

const tombstoneIsProtected = (entry, chosen) => Boolean(entry) && chosen.has(OWNER[entry.collection]);

// Parte el espacio en { general, protectedPart }. El grupo general conserva todo lo que no es un campo repartido.
export function splitWorkspace(workspace, collections, fileRecords = []) {
  const chosen = new Set(normalizeCollections(collections));
  const marks = protectedIds(workspace, collections, fileRecords);
  const general = { ...workspace };
  const protectedPart = {};
  for (const field of PARTITIONED_FIELDS) {
    const items = list(workspace[field]);
    general[field] = items.filter(record => !(hasId(record) && marks[field].has(record.id)));
    protectedPart[field] = items.filter(record => hasId(record) && marks[field].has(record.id));
  }
  const deleted = list(workspace.deleted);
  if (Array.isArray(workspace.deleted)) {
    general.deleted = deleted.filter(entry => !tombstoneIsProtected(entry, chosen));
    protectedPart.deleted = deleted.filter(entry => tombstoneIsProtected(entry, chosen));
  }
  return { general, protectedPart, protectedFileIds: marks.files };
}

// Recompone el espacio: primero lo general y después lo protegido (el orden entre grupos es siempre el mismo).
// Si por una falla un identificador estuviera en los dos grupos, gana el general y se informa en `overlaps`.
export function mergeWorkspace(general, protectedPart) {
  const merged = { ...general };
  const overlaps = [];
  if (!protectedPart) return { workspace: merged, overlaps };
  for (const field of PARTITIONED_FIELDS) {
    const base = list(general[field]);
    const seen = new Set(base.filter(hasId).map(record => record.id));
    const extra = list(protectedPart[field]).filter(record => {
      if (hasId(record) && seen.has(record.id)) { overlaps.push({ field, id: record.id }); return false; }
      return true;
    });
    merged[field] = [...base, ...extra];
  }
  if (Array.isArray(general.deleted) || Array.isArray(protectedPart.deleted)) merged.deleted = [...list(general.deleted), ...list(protectedPart.deleted)];
  return { workspace: merged, overlaps };
}

// Resumen para mostrar antes de activar o desactivar: cuántos datos quedan protegidos.
export function summarizeProtection(workspace, collections, fileRecords = []) {
  const marks = protectedIds(workspace, collections, fileRecords);
  const projectNotes = list(workspace?.projects).filter(project => marks.projects.has(project.id));
  return {
    projects: marks.projects.size,
    tasks: marks.tasks.size,
    notes: projectNotes.reduce((sum, project) => sum + list(project.notesList).length, 0),
    links: projectNotes.reduce((sum, project) => sum + list(project.links).length, 0),
    files: marks.files.size,
    focusBlocks: marks.focusBlocks.size,
    ideas: marks.ideas.size,
    videos: marks.videos.size,
    videoFolders: marks.videoFolders.size,
    learningEntries: marks.learningEntries.size
  };
}

// Qué cambia al pasar de una selección a otra: lo que se protege y lo que se libera.
export function describeChange(workspace, fromCollections, toCollections, fileRecords = []) {
  const before = protectedIds(workspace, fromCollections, fileRecords);
  const after = protectedIds(workspace, toCollections, fileRecords);
  const count = (field, source, other) => [...source[field]].filter(id => !other[field].has(id)).length;
  const fields = [...PARTITIONED_FIELDS, 'files'];
  const added = {}; const released = {};
  for (const field of fields) { added[field] = count(field, after, before); released[field] = count(field, before, after); }
  return { added, released, addsAny: fields.some(field => added[field] > 0), releasesAny: fields.some(field => released[field] > 0) };
}
