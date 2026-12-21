import { SCHEMA_VERSION, TRACKED_COLLECTIONS, isFromNewerVersion, migrateWorkspace, schemaVersionOf } from './schema';

test('un espacio sin versión se considera versión 0 y se migra sin perder datos', () => {
  const old = { name: 'Ana', projects: [{ id: 'p1', name: 'Tesis' }], tasks: [{ id: 't1', title: 'Leer' }], extra: { a: 1 } };
  expect(schemaVersionOf(old)).toBe(0);
  const migrated = migrateWorkspace(old);
  expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
  expect(migrated.projects).toEqual(old.projects);
  expect(migrated.tasks).toEqual(old.tasks);
  expect(migrated.extra).toEqual({ a: 1 });
  expect(old.schemaVersion).toBeUndefined(); // no modifica el original
});

test('versiones inválidas se tratan como 0', () => {
  for (const bad of [-1, 1.5, '1', null, NaN]) expect(schemaVersionOf({ schemaVersion: bad })).toBe(0);
  expect(schemaVersionOf(null)).toBe(0);
});

test('un espacio de una versión más nueva se detecta y no se transforma', () => {
  const future = { schemaVersion: SCHEMA_VERSION + 1, projects: [], algoNuevo: true };
  expect(isFromNewerVersion(future)).toBe(true);
  expect(migrateWorkspace(future)).toBe(future);
  expect(isFromNewerVersion({ schemaVersion: SCHEMA_VERSION })).toBe(false);
});

test('migrar dos veces da el mismo resultado', () => {
  const once = migrateWorkspace({ projects: [{ id: 'p' }] });
  expect(migrateWorkspace(once)).toEqual(once);
});

test('migrar valores que no son espacios los devuelve igual', () => {
  expect(migrateWorkspace(null)).toBeNull();
  expect(migrateWorkspace('x')).toBe('x');
});

test('las colecciones registradas incluyen las que se sincronizarán', () => {
  expect(TRACKED_COLLECTIONS).toEqual(expect.arrayContaining(['projects', 'tasks', 'ideas', 'videos', 'goals']));
});
