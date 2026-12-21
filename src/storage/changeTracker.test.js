import { TOMBSTONE_RETENTION_DAYS, createChangeTracker } from './changeTracker';
import { SCHEMA_VERSION } from './schema';

const clock = (...times) => { let i = 0; return () => times[Math.min(i++, times.length - 1)]; };
const base = () => ({ name: 'Ana', projects: [{ id: 'p1', name: 'Tesis' }], tasks: [{ id: 't1', title: 'Leer', done: false }, { id: 't2', title: 'Escribir', done: false }], ideas: [] });

test('sin referencia, el primer guardado solo agrega la versión y no marca nada', () => {
  const tracker = createChangeTracker({ now: clock('2030-01-01T00:00:00.000Z') });
  const out = tracker.track(base());
  expect(out.schemaVersion).toBe(SCHEMA_VERSION);
  expect(out.tasks[0].modifiedAt).toBeUndefined();
  expect(out.deleted).toBeUndefined();
});

test('solo se marca lo que cambió; lo demás conserva su registro exacto', () => {
  const tracker = createChangeTracker({ now: clock('2030-01-02T10:00:00.000Z') });
  const start = base();
  tracker.rebase(start);
  const next = { ...start, tasks: [start.tasks[0], { ...start.tasks[1], done: true }] };
  const out = tracker.track(next);
  expect(out.tasks[0]).toBe(start.tasks[0]);
  expect(out.tasks[1].modifiedAt).toBe('2030-01-02T10:00:00.000Z');
  expect(out.tasks[1].done).toBe(true);
  expect(out.projects[0]).toBe(start.projects[0]);
});

test('una tarea nueva queda marcada con la fecha del guardado', () => {
  const tracker = createChangeTracker({ now: clock('2030-02-01T08:00:00.000Z') });
  const start = base();
  tracker.rebase(start);
  const out = tracker.track({ ...start, tasks: [...start.tasks, { id: 't3', title: 'Nueva' }] });
  expect(out.tasks[2].modifiedAt).toBe('2030-02-01T08:00:00.000Z');
});

test('una tarea eliminada deja una marca de eliminado', () => {
  const tracker = createChangeTracker({ now: clock('2030-03-01T09:00:00.000Z') });
  const start = base();
  tracker.rebase(start);
  const out = tracker.track({ ...start, tasks: [start.tasks[0]] });
  expect(out.deleted).toEqual([{ collection: 'tasks', id: 't2', at: '2030-03-01T09:00:00.000Z' }]);
});

test('si un registro eliminado vuelve a existir, se quita su marca', () => {
  const tracker = createChangeTracker({ now: clock('2030-03-01T09:00:00.000Z', '2030-03-02T09:00:00.000Z') });
  const start = base();
  tracker.rebase(start);
  const afterDelete = tracker.track({ ...start, tasks: [start.tasks[0]] });
  const restored = tracker.track({ ...afterDelete, tasks: [...afterDelete.tasks, start.tasks[1]] });
  expect(restored.deleted).toEqual([]);
  expect(restored.tasks[1].modifiedAt).toBe('2030-03-02T09:00:00.000Z');
});

test('guardar sin cambios no agrega marcas ni cambia nada', () => {
  const tracker = createChangeTracker({ now: clock('2030-04-01T00:00:00.000Z') });
  const start = base();
  tracker.rebase(start);
  const out = tracker.track({ ...start });
  expect(out.tasks).toEqual(start.tasks);
  expect(out.deleted).toBeUndefined();
});

test('no se confunde una colección ausente con una colección vaciada', () => {
  const tracker = createChangeTracker({ now: clock('2030-05-01T00:00:00.000Z') });
  const start = base();
  tracker.rebase(start);
  const { tasks, ...withoutTasks } = start;
  const out = tracker.track(withoutTasks);
  expect(out.deleted).toBeUndefined();
});

test('las marcas de eliminado antiguas se descartan y las recientes se conservan', () => {
  const tracker = createChangeTracker({ now: clock('2030-12-31T00:00:00.000Z') });
  const old = new Date(new Date('2030-12-31T00:00:00.000Z').getTime() - (TOMBSTONE_RETENTION_DAYS + 1) * 86400000).toISOString();
  const start = { ...base(), deleted: [{ collection: 'tasks', id: 'viejo', at: old }, { collection: 'tasks', id: 'reciente', at: '2030-12-30T00:00:00.000Z' }] };
  tracker.rebase(start);
  const out = tracker.track({ ...start });
  expect(out.deleted.map(entry => entry.id)).toEqual(['reciente']);
});

test('nunca modifica los datos de entrada', () => {
  const tracker = createChangeTracker({ now: clock('2030-06-01T00:00:00.000Z') });
  const start = base();
  tracker.rebase(start);
  const next = { ...start, tasks: [{ ...start.tasks[0], title: 'Cambiada' }] };
  const snapshot = JSON.stringify(next);
  tracker.track(next);
  expect(JSON.stringify(next)).toBe(snapshot);
});

test('no toca los datos de una versión más nueva', () => {
  const tracker = createChangeTracker();
  const future = { schemaVersion: SCHEMA_VERSION + 1, tasks: [{ id: 'a' }] };
  tracker.rebase(base());
  expect(tracker.track(future)).toBe(future);
});

test('ignora registros sin id y valores que no son objetos', () => {
  const tracker = createChangeTracker({ now: clock('2030-07-01T00:00:00.000Z') });
  const start = { ...base(), tasks: [{ title: 'sin id' }, null] };
  tracker.rebase(start);
  expect(() => tracker.track({ ...start })).not.toThrow();
  expect(tracker.track(null)).toBeNull();
});

test('el orden de las claves no cuenta como cambio', () => {
  const tracker = createChangeTracker({ now: clock('2030-08-01T00:00:00.000Z') });
  const start = { ...base(), tasks: [{ id: 't1', title: 'A', done: false }] };
  tracker.rebase(start);
  const out = tracker.track({ ...start, tasks: [{ done: false, title: 'A', id: 't1' }] });
  expect(out.tasks[0]).toBe(start.tasks[0]);
});
