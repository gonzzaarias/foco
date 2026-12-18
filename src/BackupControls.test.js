import { act, fireEvent, render, screen } from '@testing-library/react';
import BackupControls from './BackupControls';

const summary = { createdAt: '2026-12-18T17:05:00.000Z', appVersion: '1.10.0', backup: { projects: 3, tasks: 12, ideas: 2, videos: 0, notes: 4, files: 5, bytes: 4404019 }, current: { projects: 1, tasks: 2, ideas: 0, videos: 0, notes: 0, files: 0, bytes: 0 } };
const click = async name => { await act(async () => { fireEvent.click(screen.getByRole('button', { name })); }); };

function webBridge(overrides = {}) {
  window.nexo = {
    isWeb: true,
    createBackup: jest.fn(async () => ({ ok: true, value: 'tramo-copia.tramo' })),
    inspectBackup: jest.fn(async () => ({ ok: true, value: summary })),
    discardBackup: jest.fn(() => ({ ok: true, value: true })),
    applyBackup: jest.fn(async () => ({ ok: true, value: { data: { name: 'Ana', projects: [], tasks: [] }, addedFiles: 5 } })),
    restoreUndoInfo: jest.fn(async () => ({ ok: true, value: null })),
    undoRestore: jest.fn(async () => ({ ok: true, value: { data: { name: 'Antes', projects: [], tasks: [] } } })),
    ...overrides
  };
}
const mount = async props => { let view; await act(async () => { view = render(<BackupControls onRestore={jest.fn()} reload={jest.fn()} {...props} />); }); return view; };

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('web: crear la copia la descarga y muestra su nombre', async () => {
  webBridge(); await mount();
  await click('Crear copia de seguridad');
  expect(window.nexo.createBackup).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Copia descargada: tramo-copia\.tramo/)).toBeInTheDocument();
});

test('web: elegir una copia muestra qué contiene y qué hay hoy, y se puede cancelar', async () => {
  webBridge(); await mount();
  await click('Restaurar copia');
  const plan = screen.getByRole('group', { name: 'Revisá la copia antes de restaurar' });
  expect(plan).toHaveTextContent('3 carpetas, 12 tareas, 4 notas, 2 ideas, 5 archivos (4,2 MB)');
  expect(plan).toHaveTextContent('Tu espacio actual tiene 1 carpeta, 2 tareas, 0 notas, 0 ideas, 0 archivos');
  expect(plan).toHaveTextContent('Tus archivos actuales no se borran');
  expect(window.nexo.applyBackup).not.toHaveBeenCalled();
  await click('Cancelar');
  expect(window.nexo.discardBackup).toHaveBeenCalled();
  expect(screen.queryByRole('group', { name: 'Revisá la copia antes de restaurar' })).not.toBeInTheDocument();
});

test('web: si el selector se cierra sin elegir, no pasa nada', async () => {
  webBridge({ inspectBackup: jest.fn(async () => ({ ok: true, value: null })) }); await mount();
  await click('Restaurar copia');
  expect(screen.queryByRole('group', { name: 'Revisá la copia antes de restaurar' })).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('web: restaurar descarga primero la copia del espacio actual, aplica y reinicia', async () => {
  webBridge(); const onRestore = jest.fn(); const reload = jest.fn(); await mount({ onRestore, reload });
  await click('Restaurar copia');
  await click('Restaurar esta copia');
  const { createBackup, applyBackup } = window.nexo;
  expect(createBackup).toHaveBeenCalledTimes(1);
  expect(createBackup.mock.invocationCallOrder[0]).toBeLessThan(applyBackup.mock.invocationCallOrder[0]);
  expect(onRestore).toHaveBeenCalledWith({ name: 'Ana', projects: [], tasks: [] });
  expect(screen.getByText(/Copia restaurada\. Reiniciando Tramo/)).toBeInTheDocument();
  expect(reload).not.toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(1200); });
  expect(reload).toHaveBeenCalledTimes(1);
});

test('web: se puede restaurar sin la copia previa si el usuario la desmarca', async () => {
  webBridge(); await mount();
  await click('Restaurar copia');
  fireEvent.click(screen.getByRole('checkbox', { name: /Descargar antes una copia/ }));
  await click('Restaurar esta copia');
  expect(window.nexo.createBackup).not.toHaveBeenCalled();
  expect(window.nexo.applyBackup).toHaveBeenCalledTimes(1);
});

test('web: si no se puede guardar la copia previa, no se restaura nada', async () => {
  webBridge({ createBackup: jest.fn(async () => ({ ok: false, error: 'Sin permiso para descargar.' })) });
  const onRestore = jest.fn(); const reload = jest.fn(); await mount({ onRestore, reload });
  await click('Restaurar copia');
  await click('Restaurar esta copia');
  expect(window.nexo.applyBackup).not.toHaveBeenCalled();
  expect(onRestore).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('no se restauró nada');
  expect(screen.getByRole('group', { name: 'Revisá la copia antes de restaurar' })).toBeInTheDocument();
  act(() => { jest.advanceTimersByTime(5000); });
  expect(reload).not.toHaveBeenCalled();
});

test('web: una copia inválida muestra el motivo', async () => {
  webBridge({ inspectBackup: jest.fn(async () => ({ ok: false, error: 'La copia está dañada o incompleta.' })) }); await mount();
  await click('Restaurar copia');
  expect(screen.getByRole('alert')).toHaveTextContent('dañada o incompleta');
  expect(screen.queryByRole('group', { name: 'Revisá la copia antes de restaurar' })).not.toBeInTheDocument();
});

test('web: si falla la restauración se avisa y no se reinicia', async () => {
  webBridge({ applyBackup: jest.fn(async () => ({ ok: false, error: 'No se pudo restaurar la copia. Tu espacio quedó como estaba.' })) });
  const reload = jest.fn(); await mount({ reload });
  await click('Restaurar copia');
  await click('Restaurar esta copia');
  expect(screen.getByRole('alert')).toHaveTextContent('Tu espacio quedó como estaba');
  act(() => { jest.advanceTimersByTime(5000); });
  expect(reload).not.toHaveBeenCalled();
});

test('web: deshacer pide confirmación y vuelve al espacio de antes', async () => {
  webBridge({ restoreUndoInfo: jest.fn(async () => ({ ok: true, value: { createdAt: '2026-12-18T17:05:00.000Z' } })) });
  const onRestore = jest.fn(); const reload = jest.fn(); await mount({ onRestore, reload });
  await click(/Deshacer la última restauración/);
  expect(window.nexo.undoRestore).not.toHaveBeenCalled();
  expect(screen.getByText(/los cambios hechos desde entonces se pierden/i)).toBeInTheDocument();
  await click('No, dejarlo así');
  expect(window.nexo.undoRestore).not.toHaveBeenCalled();
  await click(/Deshacer la última restauración/);
  await click('Sí, deshacer');
  expect(window.nexo.undoRestore).toHaveBeenCalledTimes(1);
  expect(onRestore).toHaveBeenCalledWith({ name: 'Antes', projects: [], tasks: [] });
  act(() => { jest.advanceTimersByTime(1200); });
  expect(reload).toHaveBeenCalledTimes(1);
});

test('escritorio: sigue usando createBackup y restoreBackup sin el panel de revisión', async () => {
  window.nexo = { createBackup: jest.fn(async () => ({ ok: true, value: 'C:\\copias\\tramo' })), restoreBackup: jest.fn(async () => ({ ok: true, value: { data: { name: 'X', projects: [] } } })) };
  const onRestore = jest.fn(); await mount({ onRestore });
  await click('Crear copia de seguridad');
  expect(screen.getByText('Copia completa guardada en: C:\\copias\\tramo')).toBeInTheDocument();
  await click('Restaurar copia');
  expect(onRestore).toHaveBeenCalledWith({ name: 'X', projects: [] });
  expect(screen.queryByRole('group', { name: 'Revisá la copia antes de restaurar' })).not.toBeInTheDocument();
});
