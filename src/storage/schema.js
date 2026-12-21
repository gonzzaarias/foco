// Versión del formato del espacio de trabajo. Sirve para dos cosas:
//  - migrar datos viejos de forma ordenada (una función por salto de versión), y
//  - no editar datos guardados por una versión más nueva de Tramo, que esta versión no entiende.
export const SCHEMA_VERSION = 1;

// Colecciones cuyos registros tienen `id` y llevan marca de última modificación y de eliminación.
export const TRACKED_COLLECTIONS = ['projects', 'tasks', 'ideas', 'learningEntries', 'videoFolders', 'videos', 'focusBlocks', 'goals'];

export function schemaVersionOf(workspace) {
  const version = workspace && workspace.schemaVersion;
  return Number.isInteger(version) && version >= 0 ? version : 0;
}

export const isFromNewerVersion = workspace => schemaVersionOf(workspace) > SCHEMA_VERSION;

// MIGRATIONS[n] lleva el espacio de la versión n a la n + 1. Cada migración debe ser pura y no perder datos.
const MIGRATIONS = [
  workspace => workspace // 0 -> 1: los espacios anteriores no tenían versión; solo se les pone la marca.
];

export function migrateWorkspace(workspace) {
  if (!workspace || typeof workspace !== 'object' || isFromNewerVersion(workspace)) return workspace;
  let current = workspace;
  for (let version = schemaVersionOf(workspace); version < SCHEMA_VERSION; version += 1) current = MIGRATIONS[version](current);
  return { ...current, schemaVersion: SCHEMA_VERSION };
}
