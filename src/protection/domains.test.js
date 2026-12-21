import { COLLECTIONS, PARTITIONED_FIELDS, describeChange, mergeWorkspace, normalizeCollections, protectedIds, splitWorkspace, summarizeProtection } from './domains';

const workspace = () => ({
  name: 'Ana', schemaVersion: 1, pomodoroSettings: { focusMinutes: 25 }, protection: { collections: [] },
  projects: [{ id: 'p1', name: 'Tesis', notesList: [{ id: 'n1' }, { id: 'n2' }], links: [{ id: 'l1' }] }, { id: 'p2', name: 'Casa', notesList: [], links: [] }],
  tasks: [{ id: 't1', title: 'Capítulo 1', projectId: 'p1' }, { id: 't2', title: 'Comprar pintura', projectId: 'p2' }, { id: 't3', title: 'Llamar a mamá' }],
  focusBlocks: [{ id: 'b1', title: 'Capítulo 1', taskId: 't1' }, { id: 'b2', title: 'Pintura', taskId: 't2' }, { id: 'b3', title: 'Libre' }],
  ideas: [{ id: 'i1', text: 'idea' }],
  videos: [{ id: 'v1', title: 'Clase', projectId: 'p1', localFileId: 'f1' }, { id: 'v2', title: 'Tutorial', url: 'https://x.test' }, { id: 'v3', title: 'Charla', projectId: 'p2', localFileId: 'f3' }],
  videoFolders: [{ id: 'vf1', name: 'Clases' }],
  learningEntries: [{ id: 'a1', text: 'aprender' }],
  goals: [{ id: 'g1', name: 'Meta', start: '2030-01-01', end: '2030-01-07' }],
  deleted: [{ collection: 'tasks', id: 'x1', at: 'a' }, { collection: 'ideas', id: 'x2', at: 'b' }, { collection: 'videos', id: 'x3', at: 'c' }, { collection: 'goals', id: 'x4', at: 'd' }]
});
const files = [{ id: 'f1', projectId: 'p1' }, { id: 'f2', projectId: 'p2' }, { id: 'f3', projectId: 'p2' }];
const ids = set => [...set].sort();

describe('propagación (R1)', () => {
  test('sin colecciones protegidas no se protege nada', () => {
    const marks = protectedIds(workspace(), [], files);
    for (const field of Object.keys(marks)) expect(marks[field].size).toBe(0);
  });
  test('proteger Proyectos propaga a tareas, bloques, videos del proyecto y archivos', () => {
    const marks = protectedIds(workspace(), ['projects'], files);
    expect(ids(marks.projects)).toEqual(['p1', 'p2']);
    expect(ids(marks.tasks)).toEqual(['t1', 't2']);          // la tarea personal t3 no depende de ningún proyecto
    expect(ids(marks.focusBlocks)).toEqual(['b1', 'b2']);    // b3 no viene de una tarea
    expect(ids(marks.videos)).toEqual(['v1', 'v3']);         // v2 es solo un enlace
    expect(ids(marks.files)).toEqual(['f1', 'f2', 'f3']);
  });
  test('proteger Videos propaga al archivo del video aunque su proyecto no esté protegido', () => {
    const marks = protectedIds(workspace(), ['videos'], files);
    expect(ids(marks.videos)).toEqual(['v1', 'v2', 'v3']);
    expect(ids(marks.videoFolders)).toEqual(['vf1']);
    expect(ids(marks.files)).toEqual(['f1', 'f3']);          // f2 es un adjunto común de un proyecto general
    expect(marks.tasks.size).toBe(0);
    expect(marks.projects.size).toBe(0);
  });
  test('Ideas y Aprendizaje no arrastran nada más', () => {
    const marks = protectedIds(workspace(), ['ideas', 'learning'], files);
    expect(ids(marks.ideas)).toEqual(['i1']);
    expect(ids(marks.learningEntries)).toEqual(['a1']);
    expect(marks.tasks.size + marks.videos.size + marks.projects.size + marks.files.size).toBe(0);
  });
  test('las metas nunca se protegen: no dependen de un proyecto', () => {
    const { general, protectedPart } = splitWorkspace(workspace(), COLLECTIONS, files);
    expect(general.goals).toHaveLength(1);
    expect(protectedPart.goals).toBeUndefined();
  });
  test('colecciones desconocidas o repetidas se ignoran', () => {
    expect(normalizeCollections(['ideas', 'ideas', 'otra', 'projects'])).toEqual(['projects', 'ideas']);
    expect(normalizeCollections(null)).toEqual([]);
  });
  test('espacios incompletos o con registros inválidos no rompen la clasificación', () => {
    const marks = protectedIds({ projects: [{ id: 'p' }, null, 5], tasks: 'no es lista' }, ['projects'], [null, { id: 'f' }]);
    expect(ids(marks.projects)).toEqual(['p']);
    expect(protectedIds(null, ['projects']).projects.size).toBe(0);
  });
});

describe('partir y recomponer', () => {
  test('ningún registro queda en los dos grupos y no se pierde ninguno', () => {
    for (const selection of [[], ['projects'], ['videos'], ['ideas', 'learning'], COLLECTIONS]) {
      const base = workspace();
      const { general, protectedPart } = splitWorkspace(base, selection, files);
      for (const field of PARTITIONED_FIELDS) {
        const g = general[field].map(record => record.id); const p = protectedPart[field].map(record => record.id);
        expect(g.filter(id => p.includes(id))).toEqual([]);
        expect([...g, ...p].sort()).toEqual(base[field].map(record => record.id).sort());
      }
    }
  });
  test('lo protegido no aparece en el grupo general (ni siquiera sus títulos)', () => {
    const { general } = splitWorkspace(workspace(), ['projects', 'ideas'], files);
    const text = JSON.stringify(general);
    for (const secret of ['Tesis', 'Capítulo 1', 'Comprar pintura', '"text":"idea"', '"title":"Clase"']) expect(text).not.toContain(secret);
    expect(text).toContain('Llamar a mamá'); // la tarea personal sigue siendo general
  });
  test('los campos que no se reparten (nombre, ajustes, metas) quedan en el grupo general', () => {
    const { general, protectedPart } = splitWorkspace(workspace(), COLLECTIONS, files);
    expect(general).toMatchObject({ name: 'Ana', schemaVersion: 1, pomodoroSettings: { focusMinutes: 25 } });
    expect(Object.keys(protectedPart).sort()).toEqual([...PARTITIONED_FIELDS, 'deleted'].sort());
  });
  test('partir y recomponer devuelve el mismo contenido', () => {
    for (const selection of [[], ['projects'], ['videos'], COLLECTIONS]) {
      const base = workspace();
      const { general, protectedPart } = splitWorkspace(base, selection, files);
      const { workspace: merged, overlaps } = mergeWorkspace(general, protectedPart);
      expect(overlaps).toEqual([]);
      for (const field of PARTITIONED_FIELDS) expect([...merged[field]].sort((a, b) => a.id.localeCompare(b.id))).toEqual([...base[field]].sort((a, b) => a.id.localeCompare(b.id)));
      expect(merged.name).toBe('Ana');
      expect(merged.deleted.length).toBe(base.deleted.length);
    }
  });
  test('bloqueado (sin grupo protegido) el espacio recompuesto solo tiene lo general', () => {
    const { general } = splitWorkspace(workspace(), ['projects'], files);
    const { workspace: locked } = mergeWorkspace(general, null);
    expect(locked.projects).toEqual([]);
    expect(locked.tasks.map(task => task.id)).toEqual(['t3']);
  });
  test('el orden recompuesto es siempre general primero y protegido después', () => {
    const { general, protectedPart } = splitWorkspace(workspace(), ['projects'], files);
    expect(mergeWorkspace(general, protectedPart).workspace.tasks.map(task => task.id)).toEqual(['t3', 't1', 't2']);
  });
  test('un identificador en los dos grupos se informa y gana el general', () => {
    const { workspace: merged, overlaps } = mergeWorkspace({ tasks: [{ id: 'a', title: 'general' }] }, { tasks: [{ id: 'a', title: 'protegido' }, { id: 'b' }] });
    expect(overlaps).toEqual([{ field: 'tasks', id: 'a' }]);
    expect(merged.tasks).toEqual([{ id: 'a', title: 'general' }, { id: 'b' }]);
  });
  test('las marcas de eliminado siguen a su colección', () => {
    const { general, protectedPart } = splitWorkspace(workspace(), ['projects'], files);
    expect(protectedPart.deleted.map(entry => entry.id)).toEqual(['x1']);
    expect(general.deleted.map(entry => entry.id).sort()).toEqual(['x2', 'x3', 'x4']);
  });
  test('sin lista de eliminados no se inventa una', () => {
    const base = workspace(); delete base.deleted;
    const { general, protectedPart } = splitWorkspace(base, ['projects'], files);
    expect(general.deleted).toBeUndefined(); expect(protectedPart.deleted).toBeUndefined();
  });
  test('no modifica el espacio original', () => {
    const base = workspace(); const snapshot = JSON.stringify(base);
    splitWorkspace(base, COLLECTIONS, files);
    expect(JSON.stringify(base)).toBe(snapshot);
  });
});

describe('resúmenes', () => {
  test('cuenta lo que quedaría protegido, incluidos los datos relacionados', () => {
    expect(summarizeProtection(workspace(), ['projects'], files)).toMatchObject({ projects: 2, tasks: 2, notes: 2, links: 1, files: 3, focusBlocks: 2, videos: 2 });
    expect(summarizeProtection(workspace(), [], files)).toMatchObject({ projects: 0, tasks: 0, files: 0 });
  });
  test('describe lo que se protege y lo que se libera al cambiar la selección', () => {
    const change = describeChange(workspace(), ['projects'], ['ideas'], files);
    expect(change.added.ideas).toBe(1);
    expect(change.released.tasks).toBe(2);
    expect(change.released.files).toBe(3);
    expect(change.addsAny && change.releasesAny).toBe(true);
    const same = describeChange(workspace(), ['projects'], ['projects'], files);
    expect(same.addsAny || same.releasesAny).toBe(false);
  });
});
