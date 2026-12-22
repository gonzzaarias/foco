const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { Store, empty, validateWorkspace } = require('./store.cjs');
function fixture(t) { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-store-test-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return { root, store: new Store(path.join(root, 'data')) }; }
const project = { id: 'p1', name: 'Proyecto', description: '', notes: '', color: 'sage', links: [], parentId: null };
const workspace = () => ({ ...empty(), projects: [structuredClone(project)] });
test('new workspace is empty and persisted content survives a new process instance', t => {
  const { root, store } = fixture(t); assert.deepEqual(store.readWorkspace().data, empty());
  const data = workspace(); data.name = 'Usuario'; data.tasks.push({ id: 't1', title: 'Mi tarea', projectId: 'p1', date: '', done: false });
  store.saveWorkspace(data); assert.deepEqual(new Store(path.join(root, 'data')).readWorkspace().data, data);
});
test('invalid schemas, dates, references and cyclic folders cannot overwrite valid data', t => {
  const { store } = fixture(t); store.saveWorkspace(workspace());
  for (const data of [{ ...workspace(), name: null }, { ...workspace(), projects: [{ ...project, parentId: 'p1' }] }, { ...workspace(), projects: [{ ...project, parentId: 'missing' }] }, { ...workspace(), tasks: [{ id: 't1', title: 'Task', projectId: 'p1', date: '2026-02-30', done: false }] }, { ...workspace(), projects: [{ ...project, links: [{ id: 'l1', title: 'Danger', url: 'javascript:alert(1)' }] }] }]) assert.throws(() => store.saveWorkspace(data));
  assert.deepEqual(store.readWorkspace().data, workspace());
  assert.throws(() => validateWorkspace({ ...workspace(), projects: [project, { ...project }] }));
});
test('task priorities are persisted, old tasks remain valid and unknown priorities are rejected', t => {
  const { root, store } = fixture(t);
  const prioritized = workspace();
  prioritized.tasks.push({ id: 't-high', title: 'Tarea urgente', projectId: 'p1', date: '', priority: 'high', done: false });
  store.saveWorkspace(prioritized);
  assert.equal(new Store(path.join(root, 'data')).readWorkspace().data.tasks[0].priority, 'high');

  const legacy = workspace();
  legacy.tasks.push({ id: 't-old', title: 'Tarea anterior', projectId: 'p1', date: '', done: false });
  assert.doesNotThrow(() => validateWorkspace(legacy));

  const invalid = workspace();
  invalid.tasks.push({ id: 't-invalid', title: 'Tarea inválida', projectId: 'p1', date: '', priority: 'critical', done: false });
  assert.throws(() => validateWorkspace(invalid));
});
test('class series metadata is persisted and malformed class tasks are rejected', t => {
  const { root, store } = fixture(t);
  const data = workspace();
  data.tasks = [
    { id: 'class-1', title: 'APEX: clase 1', projectId: 'p1', date: '', done: false, classSeriesId: 'series-apex', classSeriesName: 'APEX', classNumber: 1 },
    { id: 'class-2', title: 'APEX: clase 2', projectId: 'p1', date: '', done: false, classSeriesId: 'series-apex', classSeriesName: 'APEX', classNumber: 2 },
  ];
  store.saveWorkspace(data);
  assert.deepEqual(new Store(path.join(root, 'data')).readWorkspace().data.tasks, data.tasks);
  assert.throws(() => validateWorkspace({ ...data, tasks: [{ ...data.tasks[0], classNumber: 0 }] }));
  assert.throws(() => validateWorkspace({ ...data, tasks: [{ ...data.tasks[0], classSeriesName: '' }] }));
});
test('watched video status and notes are saved and validated', t => {
  const { root, store } = fixture(t);
  const data = workspace();
  data.videos.push({ id: 'v1', title: 'Aprender algo', url: 'https://example.com/video', folderId: '', watched: true, note: 'El título prometía otra cosa.' });
  store.saveWorkspace(data);
  assert.deepEqual(new Store(path.join(root, 'data')).readWorkspace().data, data);

  assert.throws(() => validateWorkspace({ ...data, videos: [{ ...data.videos[0], watched: 'yes' }] }));
  assert.throws(() => validateWorkspace({ ...data, videos: [{ ...data.videos[0], note: 'x'.repeat(4001) }] }));
});
test('learning entries persist with completion dates and reject invalid records', t => {
  const { root, store } = fixture(t);
  const data = workspace();
  data.learningEntries = [{ id: 'learn-1', text: 'Entender cómo funcionan los algoritmos.', createdAt: '2026-09-20', completed: true, completedAt: '2026-09-24' }];
  store.saveWorkspace(data);
  assert.deepEqual(new Store(path.join(root, 'data')).readWorkspace().data, data);
  assert.throws(() => validateWorkspace({ ...data, learningEntries: [{ ...data.learningEntries[0], completedAt: '2026-02-30' }] }));
  assert.throws(() => validateWorkspace({ ...data, learningEntries: [{ ...data.learningEntries[0], completed: false }] }));
  assert.doesNotThrow(() => validateWorkspace({ ...workspace(), learningEntries: undefined }));
});
test('Pomodoro settings and daily blocks persist and reject invalid data', t => {
  const { root, store } = fixture(t);
  const data = workspace();
  data.pomodoroSettings = { mode: 'blocks', focusMinutes: 45, breakMinutes: 10 };
  data.focusBlocks = [{ id: 'focus-1', date: '2026-09-30', title: 'Leer un capítulo', note: 'Tomar apuntes', priority: 'high', done: false }];
  store.saveWorkspace(data);
  assert.deepEqual(new Store(path.join(root, 'data')).readWorkspace().data, data);
  assert.throws(() => validateWorkspace({ ...data, pomodoroSettings: { ...data.pomodoroSettings, mode: 'anything' } }));
  assert.throws(() => validateWorkspace({ ...data, pomodoroSettings: { ...data.pomodoroSettings, focusMinutes: 0 } }));
  assert.throws(() => validateWorkspace({ ...data, focusBlocks: [{ ...data.focusBlocks[0], date: '2026-02-30' }] }));
  assert.throws(() => validateWorkspace({ ...data, focusBlocks: [{ ...data.focusBlocks[0], priority: 'urgent' }] }));
  assert.doesNotThrow(() => validateWorkspace(workspace()));
});

test('Pomodoro por tareas es un modo válido y sus datos se guardan', () => {
  const data = workspace();
  data.pomodoroSettings = { mode: 'tasks', focusMinutes: 25, breakMinutes: 5, showTaskInWidget: false };
  data.focusBlocks = [{ id: 'focus-task', date: '2026-09-30', title: 'Estudiar Java', note: '', priority: 'none', done: false, taskId: 't1' }];
  assert.doesNotThrow(() => validateWorkspace(data));
});
test('damaged primary restores prior validated state and preserves damaged file', t => {
  const { root, store } = fixture(t); store.saveWorkspace(workspace()); store.saveWorkspace({ ...workspace(), name: 'Último cambio' });
  fs.writeFileSync(store.file, '{damaged');
  const restored = new Store(path.join(root, 'data')); assert.equal(restored.readWorkspace().readOnly, false); assert.match(restored.readWorkspace().error, /recuperó/); assert.deepEqual(restored.readWorkspace().data, workspace());
  assert.ok(fs.readdirSync(store.root).some(file => file.startsWith('workspace-damaged-')));
  restored.saveWorkspace({ ...workspace(), name: 'Recuperado' }); assert.equal(new Store(store.root).readWorkspace().data.name, 'Recuperado');
});
test('unreadable primary and backup do not silently overwrite original data', t => {
  const { store } = fixture(t); fs.writeFileSync(store.file, 'broken'); fs.writeFileSync(store.previous, 'also broken');
  const broken = new Store(store.root); assert.equal(broken.readWorkspace().readOnly, true); assert.throws(() => broken.saveWorkspace(empty())); assert.equal(fs.readFileSync(store.file, 'utf8'), 'broken');
});
test('files survive deletion of originals and exports verify content', t => {
  const { root, store } = fixture(t); store.saveWorkspace(workspace());
  const source = path.join(root, 'apunte.txt'); fs.writeFileSync(source, 'Mi apunte');
  const [file] = store.importFiles('p1', [source]); fs.unlinkSync(source);
  const reloaded = new Store(store.root); const exported = path.join(root, 'export.txt'); reloaded.exportFile(file.id, exported); assert.equal(fs.readFileSync(exported, 'utf8'), 'Mi apunte');
  assert.throws(() => store.exportFile(file.id, store.file));
  fs.writeFileSync(path.join(store.assets, file.hash), 'alterado'); assert.throws(() => store.exportFile(file.id, exported)); assert.equal(fs.readFileSync(exported, 'utf8'), 'Mi apunte');
});
test('complete backup restores tasks and attachments and retains pre-restore copy', t => {
  const { root, store } = fixture(t); store.saveWorkspace(workspace()); const source = path.join(root, 'nota.txt'); fs.writeFileSync(source, 'Contenido'); const [file] = store.importFiles('p1', [source]);
  const backup = store.createBackup(root); store.saveWorkspace({ ...workspace(), name: 'Cambio posterior' });
  const restored = store.restoreBackup(backup); assert.deepEqual(restored.data, workspace()); assert.ok(fs.existsSync(path.join(restored.previousBackup, 'workspace.json'))); assert.equal(store.verifiedBytes(file).toString(), 'Contenido');
  const other = new Store(path.join(root, 'other')); other.restoreBackup(backup); assert.deepEqual(other.readWorkspace().data, workspace()); assert.equal(other.verifiedBytes(file).toString(), 'Contenido');
});
test('corrupt or incomplete backups are rejected without modifying active workspace', t => {
  const { root, store } = fixture(t); store.saveWorkspace(workspace()); const source = path.join(root, 'a.txt'); fs.writeFileSync(source, 'a'); const [file] = store.importFiles('p1', [source]); const backup = store.createBackup(root);
  store.saveWorkspace({ ...workspace(), name: 'Keep me' });
  fs.writeFileSync(path.join(backup, 'attachments', file.hash), 'b'); assert.throws(() => store.restoreBackup(backup)); assert.equal(store.readWorkspace().data.name, 'Keep me');
  assert.throws(() => store.restoreBackup(root));
});
test('unchanged saves preserve previous recovery snapshot', t => {
  const { store } = fixture(t); store.saveWorkspace(workspace()); store.saveWorkspace({ ...workspace(), name: 'Current' }); const before = fs.readFileSync(store.previous, 'utf8'); store.saveWorkspace({ ...workspace(), name: 'Current' }); assert.equal(fs.readFileSync(store.previous, 'utf8'), before);
});
test('restoration can recover a read-only damaged space', t => {
  const { root, store } = fixture(t); store.saveWorkspace(workspace()); const backup = store.createBackup(root); fs.writeFileSync(store.file, 'broken'); fs.writeFileSync(store.previous, 'broken');
  const recovered = new Store(store.root); assert.ok(recovered.readOnly); recovered.restoreBackup(backup); assert.equal(recovered.readOnly, false); assert.deepEqual(recovered.readWorkspace().data, workspace());
});
test('las metas (sprints) se guardan y se rechazan las inválidas', t => {
  const { root, store } = fixture(t);
  const data = workspace();
  data.goals = [{ id: 'goal-1', name: 'Entrega final', start: '2026-12-01', end: '2026-12-15' }];
  store.saveWorkspace(data);
  assert.deepEqual(new Store(path.join(root, 'data')).readWorkspace().data, data);
  assert.throws(() => validateWorkspace({ ...data, goals: [{ ...data.goals[0], end: '2026-11-30' }] }));
  assert.throws(() => validateWorkspace({ ...data, goals: [{ ...data.goals[0], start: '2026-02-30' }] }));
  assert.throws(() => validateWorkspace({ ...data, goals: [{ ...data.goals[0], name: '   ' }] }));
  assert.throws(() => validateWorkspace({ ...data, goals: [data.goals[0], data.goals[0]] }));
  assert.doesNotThrow(() => validateWorkspace(workspace()));
});
test('videos: carpetas, referencias y miniaturas se validan', t => {
  const { root, store } = fixture(t);
  const data = workspace();
  data.videoFolders = [{ id: 'f1', name: 'Clases' }];
  data.videos = [{ id: 'v1', title: 'Video', url: 'https://example.com/v', folderId: 'f1', watched: false }];
  store.saveWorkspace(data);
  assert.deepEqual(new Store(path.join(root, 'data')).readWorkspace().data, data);
  const withVideo = extra => ({ ...data, videos: [{ ...data.videos[0], ...extra }] });
  assert.throws(() => validateWorkspace(withVideo({ folderId: 'inexistente' })));
  assert.throws(() => validateWorkspace(withVideo({ url: 'javascript:alert(1)' })));
  assert.throws(() => validateWorkspace(withVideo({ title: 'x'.repeat(101) })));
  assert.throws(() => validateWorkspace(withVideo({ thumbnail: 'data:text/html;base64,AAAA' })));
  assert.throws(() => validateWorkspace({ ...data, videoFolders: [{ id: 'f1', name: 'Clases' }, { id: 'f2', name: 'clases' }] }));
  assert.doesNotThrow(() => validateWorkspace(withVideo({ thumbnail: 'data:image/png;base64,AAAA' })));
  assert.doesNotThrow(() => validateWorkspace(withVideo({ channel: 'Khan Academy', duration: 1122 })));
  assert.throws(() => validateWorkspace(withVideo({ duration: 0 })));
  assert.throws(() => validateWorkspace(withVideo({ duration: 12.5 })));
  assert.throws(() => validateWorkspace(withVideo({ duration: '90' })));
  assert.throws(() => validateWorkspace(withVideo({ channel: 'x'.repeat(101) })));
});
test('un guardado inválido no pisa los videos ya guardados', t => {
  const { store } = fixture(t);
  const data = workspace();
  data.videos = [{ id: 'v1', title: 'Video', url: 'https://example.com/v', note: 'ok' }];
  store.saveWorkspace(data);
  assert.throws(() => store.saveWorkspace({ ...data, videos: [{ ...data.videos[0], note: 'x'.repeat(4001) }] }));
  assert.deepEqual(store.readWorkspace().data, data);
});
