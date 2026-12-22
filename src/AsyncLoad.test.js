import { act, render, screen } from '@testing-library/react';
import App from './App';

const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const saved = { name: 'Ana', projects: [], tasks: [{ id: 't1', title: 'Tarea guardada', projectId: '', date: '', done: false }], ideas: [] };
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('foco-intro-last-seen-date', localToday());
  localStorage.setItem('foco-welcome-seen', 'yes');
  localStorage.setItem('foco-whatsnew-seen-version', '1.10.0');
  Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => 'test-id' } });
});

test('la app espera a leer el espacio y no guarda nada mientras tanto', async () => {
  let release;
  window.nexo = {
    readWorkspace: jest.fn(() => new Promise(resolve => { release = () => resolve({ data: saved, error: '', readOnly: false }); })),
    saveWorkspace: jest.fn(() => ({ ok: true }))
  };
  render(<App />);
  expect(screen.getByRole('status', { name: 'Cargando Tramo' })).toBeInTheDocument();
  expect(document.querySelector('.app')).toBeNull();
  await flush();
  expect(window.nexo.saveWorkspace).not.toHaveBeenCalled();
  await act(async () => { release(); });
  expect(screen.queryByRole('status', { name: 'Cargando Tramo' })).not.toBeInTheDocument();
  expect(document.querySelector('.app')).not.toBeNull();
  expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Ana', tasks: [expect.objectContaining({ title: 'Tarea guardada' })] }));
});

test('un puente sincrónico sigue funcionando igual que antes', async () => {
  window.nexo = { readWorkspace: jest.fn(() => ({ data: saved, error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })) };
  await act(async () => { render(<App />); });
  expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: [expect.objectContaining({ title: 'Tarea guardada' })] }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('datos ilegibles: se avisa, queda en solo lectura y no se escribe nada', async () => {
  window.nexo = {
    readWorkspace: jest.fn(() => ({ data: null, error: 'No se pudieron leer los datos guardados en este navegador.', readOnly: true })),
    saveWorkspace: jest.fn(() => ({ ok: true }))
  };
  await act(async () => { render(<App />); });
  expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron leer los datos guardados en este navegador.');
  await flush();
  expect(window.nexo.saveWorkspace).not.toHaveBeenCalled();
});

test('si el puente devuelve datos vacíos sin marcarlos de solo lectura, igual no se escribe sobre lo guardado', async () => {
  window.nexo = { readWorkspace: jest.fn(() => ({ data: null, error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })) };
  await act(async () => { render(<App />); });
  expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron leer los datos guardados.');
  await flush();
  expect(window.nexo.saveWorkspace).not.toHaveBeenCalled();
});

test('si la lectura falla o no hay puente, la vista queda en solo lectura sin escribir', async () => {
  window.nexo = { readWorkspace: jest.fn(() => { throw new Error('sin acceso'); }), saveWorkspace: jest.fn(() => ({ ok: true })) };
  await act(async () => { render(<App />); });
  expect(screen.getByRole('alert')).toHaveTextContent('Abrí Tramo desde la aplicación de escritorio');
  await flush();
  expect(window.nexo.saveWorkspace).not.toHaveBeenCalled();
});

test('un error al guardar se muestra y la app sigue usable', async () => {
  window.nexo = {
    readWorkspace: jest.fn(() => ({ data: saved, error: '', readOnly: false })),
    saveWorkspace: jest.fn(async () => ({ ok: false, error: 'Disco lleno' }))
  };
  await act(async () => { render(<App />); });
  await flush();
  expect(screen.getByRole('alert')).toHaveTextContent('Disco lleno');
  expect(document.querySelector('.app')).not.toBeNull();
});

test('una excepción al guardar muestra el aviso genérico', async () => {
  window.nexo = {
    readWorkspace: jest.fn(() => ({ data: saved, error: '', readOnly: false })),
    saveWorkspace: jest.fn(() => { throw new Error('boom'); })
  };
  await act(async () => { render(<App />); });
  await flush();
  expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron guardar los cambios');
});

describe('versión de los datos en web y móvil', () => {
  test('en web, un espacio anterior se guarda con versión y sin perder nada', async () => {
    window.nexo = { isWeb: true, readWorkspace: jest.fn(() => ({ data: saved, error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })) };
    await act(async () => { render(<App />); });
    const last = window.nexo.saveWorkspace.mock.calls.at(-1)[0];
    expect(last.schemaVersion).toBe(1);
    expect(last.tasks).toEqual([expect.objectContaining({ id: 't1', title: 'Tarea guardada' })]);
    expect(last.tasks[0].modifiedAt).toBeUndefined(); // abrir la app no cuenta como editar
  });

  test('en web, datos de una versión más nueva se muestran pero no se editan ni se guardan', async () => {
    const future = { ...saved, schemaVersion: 99, campoNuevo: { x: 1 } };
    window.nexo = { isWeb: true, readWorkspace: jest.fn(() => ({ data: future, error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })) };
    await act(async () => { render(<App />); });
    expect(await screen.findByRole('alert')).toHaveTextContent('versión más nueva de Tramo');
    expect(window.nexo.saveWorkspace).not.toHaveBeenCalled();
  });

  test('en escritorio no se agrega versión ni marcas al espacio', async () => {
    window.nexo = { readWorkspace: jest.fn(() => ({ data: saved, error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })) };
    await act(async () => { render(<App />); });
    const last = window.nexo.saveWorkspace.mock.calls.at(-1)[0];
    expect(last.schemaVersion).toBeUndefined();
    expect(last.deleted).toBeUndefined();
  });
});

describe('bienvenida en web y móvil', () => {
  const openWelcome = async extra => {
    localStorage.removeItem('foco-welcome-seen');
    window.nexo = { readWorkspace: jest.fn(() => ({ data: saved, error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })), ...extra };
    await act(async () => { render(<App />); });
    return screen.findByRole('dialog', { name: 'Bienvenida a Tramo' });
  };
  const { within, fireEvent } = require('@testing-library/react');

  test('explica que los datos quedan en el dispositivo y la cuenta aún no está disponible', async () => {
    const dialog = await openWelcome({ isWeb: true });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(within(dialog).getByRole('heading', { name: '¿Dónde guardamos tus datos?' })).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: /En este dispositivo/ })).toHaveAttribute('aria-checked', 'true');
    const account = within(dialog).getByRole('radio', { name: /Con una cuenta Tramo/ });
    expect(account).toHaveAttribute('aria-checked', 'false');
    expect(account).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getByText('Próximamente')).toBeInTheDocument();
    fireEvent.click(account);
    expect(account).toHaveAttribute('aria-checked', 'false'); // elegirla no cambia nada
    expect(localStorage.getItem('tramo-storage-mode')).toBeNull();
  });

  test('en web no menciona Windows ni la firma de editor', async () => {
    const dialog = await openWelcome({ isWeb: true });
    for (let i = 0; i < 3; i += 1) fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(within(dialog).getByRole('heading', { name: 'Estás probando una beta' })).toBeInTheDocument();
    expect(dialog.textContent).not.toMatch(/Windows|firma de editor/);
  });

  test('en escritorio la bienvenida conserva su paso de datos locales', async () => {
    const dialog = await openWelcome({});
    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
    expect(within(dialog).getByRole('heading', { name: 'Lo tuyo queda tuyo' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio')).not.toBeInTheDocument();
  });
});
