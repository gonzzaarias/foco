import { act, render, screen, fireEvent, createEvent, waitFor, within } from '@testing-library/react';
import App from './App';

// La aplicación lee el espacio de forma asincrónica antes de mostrarse.
async function renderApp() {
  let view;
  await act(async () => { view = render(<App />); });
  return view;
}
const empty = () => ({ name: '', projects: [], tasks: [], ideas: [] });
const localToday = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const mainNavigation = () => within(screen.getByRole('navigation', { name: 'Navegación principal' }));
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('foco-intro-last-seen-date', localToday());
  localStorage.setItem('foco-welcome-seen', 'yes');
  localStorage.setItem('foco-whatsnew-seen-version', '1.10.0');
  window.nexo = { readWorkspace: jest.fn(() => ({ data: empty(), error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })) };
  Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => 'test-task-id' } });
});
test('Tramo shows a 2.8-second daily glimpse and opens on Crear', async () => {
  jest.useFakeTimers();
  localStorage.removeItem('foco-intro-last-seen-date');
  const app = await renderApp();
  expect(screen.getByRole('status', { name: 'Tramo' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '¿Qué querés hacer?' })).toBeInTheDocument();
  expect(localStorage.getItem('foco-intro-last-seen-date')).toBe(localToday());
  act(() => jest.advanceTimersByTime(2799));
  expect(screen.getByRole('status', { name: 'Tramo' })).toBeInTheDocument();
  act(() => jest.advanceTimersByTime(1));
  expect(screen.queryByRole('status', { name: 'Tramo' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '¿Qué querés hacer?' })).toBeInTheDocument();
  app.unmount();
  jest.useRealTimers();
  await renderApp();
  expect(screen.queryByRole('status', { name: 'Tramo' })).not.toBeInTheDocument();
});
test('mobile navigation opens Home, Projects, Create, Calendar and Profile', async () => {
  await renderApp();
  const root = document.querySelector('.app');
  for (const [label, view] of [['Inicio', 'today'], ['Proyectos', 'projects'], ['Crear', 'create'], ['Calendario', 'calendar'], ['Perfil', 'settings']]) {
    fireEvent.click(document.querySelector(`.mobile-nav-item[aria-label="${label}"]`));
    expect(root).toHaveAttribute('data-view', view);
  }
});
test('mobile viewport fixes app zoom at 100% and hides the zoom setting', async () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  localStorage.setItem('nexo-zoom', '150');
  const app = await renderApp();
  const root = app.container.querySelector('.app');
  expect(root).toHaveAttribute('data-zoom', '100');
  expect(root.style.zoom).toBe('100%');
  fireEvent.click(document.querySelector('.mobile-nav-item[aria-label="Perfil"]'));
  expect(screen.queryByRole('heading', { name: 'Zoom' })).not.toBeInTheDocument();
  fireEvent.keyDown(window, { key: '-', ctrlKey: true });
  expect(root).toHaveAttribute('data-zoom', '100');
  expect(localStorage.getItem('nexo-zoom')).toBe('150');
  app.unmount();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});

test('desktop keeps its saved zoom control', async () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
  localStorage.setItem('nexo-zoom', '120');
  const app = await renderApp();
  expect(app.container.querySelector('.app')).toHaveAttribute('data-zoom', '120');
  fireEvent.click(mainNavigation().getByRole('button', { name: 'Configuración' }));
  expect(screen.getByRole('heading', { name: 'Zoom' })).toBeInTheDocument();
  app.unmount();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});

test('the mobile app opens on Today', async () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  const app = await renderApp();
  expect(document.querySelector('.app')).toHaveAttribute('data-view', 'today');
  app.unmount();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});
test('mobile Today shows a single empty state and hides the back arrow at the root', async () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  const app = await renderApp();
  expect(app.container.querySelector('.current-leg-empty')).toBeInTheDocument();
  expect(app.container.querySelector('.today-header')).toBeNull();
  expect(within(app.container.querySelector('.today-workspace')).getAllByText('Todo despejado por acá.')).toHaveLength(1);
  expect(app.container.querySelector('.next-legs')).toBeNull();
  expect(app.container.querySelector('.mobile-appbar [aria-label="Atrás"]')).toBeNull();
  app.unmount();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});

test.each([1, 2, 5])('mobile Today keeps %i tasks in order in dark mode', async (count) => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  localStorage.setItem('nexo-theme', 'dark');
  const tasks = Array.from({ length: count }, (_, index) => ({ id: 'today-' + (index + 1), title: 'Tramo ' + (index + 1), projectId: '', date: localToday(), priority: 'none', done: false }));
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), tasks }, error: '', readOnly: false });
  const app = await renderApp();
  expect(app.container.querySelector('.app')).toHaveAttribute('data-theme', 'dark');
  expect(app.container.querySelector('.current-leg .task-title')).toHaveTextContent('Tramo 1');
  if (count === 1) {
    expect(app.container.querySelector('.next-legs')).toBeNull();
  } else {
    expect(within(app.container.querySelector('.next-legs')).getByRole('heading', { name: new RegExp('OTROS TRAMOS ' + (count - 1)) })).toBeInTheDocument();
    expect(app.container.querySelectorAll('.next-legs .task')).toHaveLength(count - 1);
  }
  if (count === 2) {
    fireEvent.click(screen.getByRole('checkbox', { name: 'Completar Tramo 1' }));
    expect(app.container.querySelector('.current-leg .task-title')).toHaveTextContent('Tramo 2');
    expect(app.container.querySelector('.next-legs')).toBeNull();
  }
  app.unmount();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});

test('mobile quick add keeps date hidden until requested and a future date switches to Próximo', async () => {
  const originalWidth = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  const app = await renderApp();
  const composer = app.container.querySelector('.today-create-content');
  const input = screen.getByRole('textbox', { name: 'Nueva tarea' });
  expect(composer).not.toHaveClass('is-expanded');
  fireEvent.focus(input);
  expect(composer).not.toHaveClass('is-expanded');
  expect(screen.getByRole('button', { name: 'Mostrar opciones de tarea' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Mostrar opciones de tarea' }));
  expect(composer).toHaveClass('is-expanded');
  fireEvent.change(screen.getByLabelText('Fecha de la tarea'), { target: { value: '2099-12-31' } });
  expect(within(app.container.querySelector('.today-create-options')).getByRole('button', { name: 'Próximo' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(input, { target: { value: 'Preparar el examen' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sumar tarea' }));
  await waitFor(() => expect(app.container.querySelector('.app')).toHaveAttribute('data-view', 'next'));
  expect(screen.getByText('Preparar el examen')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Nueva tarea' })).toBeInTheDocument();
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: [expect.objectContaining({ title: 'Preparar el examen', date: '2099-12-31' })] })));
  app.unmount();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth });
});

test('Crear can save a task for Próximo', async () => {
  await renderApp();
  fireEvent.click(mainNavigation().getByRole('button', { name: 'Crear' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea' }), { target: { value: 'Leer el próximo capítulo' } });
  fireEvent.click(within(document.querySelector('.create-options')).getByRole('button', { name: 'Próximo' }));
  fireEvent.click(within(document.querySelector('.create-composer')).getByRole('button', { name: 'Crear', exact: true }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: [expect.objectContaining({ title: 'Leer el próximo capítulo', date: '', projectId: '' })],
  })));
});
test('offline app starts empty and saves a manually created task locally', async () => {
  await renderApp();
  expect(screen.queryByRole('region', { name: 'Asistente Gemini' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '¿Qué querés hacer?' })).toBeInTheDocument();
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ }));
  expect(screen.getByRole('heading', { name: 'Elegí tu próximo paso.' })).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea' }), { target: { value: 'Organizar mi semana' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sumar tarea' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: [expect.objectContaining({ title: 'Organizar mi semana' })] })));
  expect(screen.getByText('Organizar mi semana')).toBeInTheDocument();
});
// Clases está en pausa (CLASES_DISPONIBLES = false en App.jsx): reactivar junto con el apartado.
test.skip('Crear ofrece Hoy, carpeta y clases opcionales desde una pantalla dedicada', async () => {
  const project = { id: 'project-1', name: 'Curso', description: '', notes: '', color: 'sage', links: [], parentId: null };
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [project] }, error: '', readOnly: false });
  await renderApp();

  fireEvent.click(mainNavigation().getByRole('button', { name: 'Crear' }));
  expect(screen.getByRole('heading', { name: '¿Qué querés hacer?' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Clases' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea' }), { target: { value: 'Preparar parcial' } });
  fireEvent.click(screen.getByRole('button', { name: 'En carpeta' }));
  expect(screen.getByLabelText('Elegí una carpeta')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Elegí una carpeta'), { target: { value: 'project-1' } });
  fireEvent.click(within(document.querySelector('.create-composer')).getByRole('button', { name: 'Crear', exact: true }));

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: [expect.objectContaining({ title: 'Preparar parcial', projectId: 'project-1', date: '' })],
  })));
  fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Activar apartado Clases' }));
  fireEvent.click(mainNavigation().getByRole('button', { name: 'Crear' }));
  fireEvent.click(within(document.querySelector('.create-options')).getByRole('button', { name: 'Clases' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea' }), { target: { value: 'APEX' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Cantidad de clases' }), { target: { value: '2' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Carpeta (opcional)' }), { target: { value: 'project-1' } });
  fireEvent.click(within(document.querySelector('.create-composer')).getByRole('button', { name: 'Crear', exact: true }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: expect.arrayContaining([
      expect.objectContaining({ title: 'APEX: clase 1', classNumber: 1, projectId: 'project-1' }),
      expect.objectContaining({ title: 'APEX: clase 2', classNumber: 2, projectId: 'project-1' }),
    ]),
  })));
});
test('loads saved content and reports disk failures', async () => {
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), name: 'Usuario' }, error: '', readOnly: false });
  window.nexo.saveWorkspace.mockReturnValue({ ok: false, error: 'Disco lleno' });
  await renderApp(); fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ })); expect(screen.getByRole('heading', { name: 'Elegí tu próximo paso.' })).toBeInTheDocument(); expect(screen.getByRole('alert')).toHaveTextContent('Disco lleno');
});
test('read-only recovery state never overwrites disk and still exposes restore controls', async () => {
  window.nexo.readWorkspace.mockReturnValue({ data: empty(), error: 'Datos dañados', readOnly: true }); await renderApp();
  expect(window.nexo.saveWorkspace).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true })); expect(screen.getByRole('button', { name: 'Restaurar copia' })).toBeInTheDocument();
});
test('keyboard shortcuts, zoom and tonalities can be personalized', async () => {
  await renderApp();
  fireEvent.keyDown(window, { key: '7', ctrlKey: true });
  expect(screen.getByRole('heading', { name: 'Apariencia' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Océano' }));
  expect(screen.getByRole('button', { name: 'Océano' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.wheel(window, { ctrlKey: true, deltaY: -100 });
  expect(screen.getByText('110%')).toBeInTheDocument();
  fireEvent.keyDown(window, { key: '0', ctrlKey: true });
  expect(screen.getByText('100%')).toBeInTheDocument();
  expect(localStorage.getItem('nexo-theme')).toBe('ocean');
});
test('creates a prioritized task and displays its priority', async () => {
  await renderApp();
  fireEvent.keyDown(window, { key: 'n', ctrlKey: true });
  fireEvent.change(screen.getByRole('textbox', { name: 'Tarea' }), { target: { value: 'Resolver primero' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Alta' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: [expect.objectContaining({ title: 'Resolver primero', priority: 'high' })],
  })));
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ }));
  expect(screen.getByText('Resolver primero')).toBeInTheDocument();
  expect(screen.getByText('Alta')).toBeInTheDocument();
});
test('quick add sends a task to a selected project horizon', async () => {
  const project = { id: 'project-1', name: 'Estudio', description: '', notes: '', color: 'sage', links: [], parentId: null };
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [project] }, error: '', readOnly: false });
  await renderApp();

  fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea' }), { target: { value: 'Preparar examen' } });
  fireEvent.click(within(document.querySelector('.today-create-options')).getByRole('button', { name: 'En carpeta' }));
  expect(screen.getByRole('combobox', { name: 'Carpeta de la tarea' })).toHaveValue('project-1');
  fireEvent.click(screen.getByRole('button', { name: 'Sumar tarea' }));

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: [expect.objectContaining({ title: 'Preparar examen', projectId: 'project-1', date: '' })],
  })));
});
test('moves an existing task from Today to a selected project horizon', async () => {
  const project = { id: 'project-1', name: 'Trabajo', description: '', notes: '', color: 'sage', links: [], parentId: null };
  const task = { id: 'task-1', title: 'Tarea suelta', projectId: '', date: '2020-01-01', priority: 'none', done: false };
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [project], tasks: [task] }, error: '', readOnly: false });
  await renderApp();

  fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Mover Tarea suelta' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Nuevo destino' }), { target: { value: 'project:project-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Mover', exact: true }));

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: [expect.objectContaining({ id: 'task-1', projectId: 'project-1', date: '' })],
  })));
});

test('edits a task date and saves the change locally', async () => {
  const task = { id: 'task-1', title: 'Preparar informe', projectId: '', date: '2020-01-01', priority: 'none', done: false };
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), tasks: [task] }, error: '', readOnly: false });
  await renderApp();

  fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Editar Preparar informe' }));
  fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2099-12-31' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios', exact: true }));

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: [expect.objectContaining({ id: 'task-1', date: '2099-12-31' })],
  })));
});

test('completed tasks leave the active list and can be reactivated from Completadas', async () => {
  const task = { id: 'task-1', title: 'Entregar informe', projectId: '', date: '2020-01-01', priority: 'none', done: false };
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), tasks: [task] }, error: '', readOnly: false });
  await renderApp();

  fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Completar Entregar informe' }));
  expect(screen.queryByText('Entregar informe')).not.toBeInTheDocument();
  fireEvent.click(mainNavigation().getByRole('button', { name: 'Completadas' }));
  expect(screen.getByText('Entregar informe')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Reactivar Entregar informe' }));

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: [expect.objectContaining({ id: 'task-1', done: false })],
  })));
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ }));
  expect(screen.getByText('Entregar informe')).toBeInTheDocument();
});

test('dark appearance can be selected and persists locally', async () => {
  await renderApp();
  fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Oscuro' }));

  expect(screen.getByRole('button', { name: 'Oscuro' })).toHaveAttribute('aria-pressed', 'true');
  expect(localStorage.getItem('nexo-theme')).toBe('dark');
});

test('Pomodoro is optional and saves custom mode, time, blocks, completion and undo', async () => {
  await renderApp();
  expect(screen.queryByRole('button', { name: 'Pomodoro' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true }));
  fireEvent.click(screen.getAllByRole('checkbox', { name: 'Activar apartado' })[0]);
  expect(localStorage.getItem('nexo-pomodoro-enabled')).toBe('true');
  fireEvent.click(mainNavigation().getByRole('button', { name: 'Pomodoro' }));

  fireEvent.click(screen.getByRole('button', { name: 'Por bloques' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Minutos de concentración' }), { target: { value: '45' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea de Pomodoro' }), { target: { value: 'Leer un capítulo' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Detalle de la tarea' }), { target: { value: 'Tomar apuntes' } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));

  expect(screen.getByText('45:00')).toBeInTheDocument();
  expect(screen.getByLabelText('Bloque 1 de 5')).toBeInTheDocument();
  expect(screen.getByText('Leer un capítulo')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Completar Leer un capítulo' }));
  expect(screen.queryByText('Leer un capítulo')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
  expect(screen.getByText('Leer un capítulo')).toBeInTheDocument();

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    pomodoroSettings: expect.objectContaining({ mode: 'blocks', focusMinutes: 45 }),
    focusBlocks: [expect.objectContaining({ title: 'Leer un capítulo', note: 'Tomar apuntes', done: false })],
  })));
});

// Clases está en pausa (CLASES_DISPONIBLES = false en App.jsx): reactivar junto con el apartado.
test.skip('Clases creates a numbered series, edits individual classes and exposes them in its project', async () => {
  let nextId = 0;
  Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => `class-test-${++nextId}` } });
  const project = { id: 'project-1', name: 'Curso', description: '', notes: '', color: 'sage', links: [], parentId: null };
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [project] }, error: '', readOnly: false });
  await renderApp();

  fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Activar apartado Clases' }));
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Hoy/ }));
  fireEvent.click(within(document.querySelector('.today-create-options')).getByRole('button', { name: 'Clases' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Nombre de la serie de clases' }), { target: { value: 'APEX' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Cantidad de clases' }), { target: { value: '3' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Carpeta opcional para las clases' }), { target: { value: 'project-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear clases' }));

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: expect.arrayContaining([
      expect.objectContaining({ title: 'APEX: clase 1', classNumber: 1, classSeriesName: 'APEX', projectId: 'project-1' }),
      expect.objectContaining({ title: 'APEX: clase 2', classNumber: 2, classSeriesName: 'APEX', projectId: 'project-1' }),
      expect.objectContaining({ title: 'APEX: clase 3', classNumber: 3, classSeriesName: 'APEX', projectId: 'project-1' }),
    ]),
  })));

  fireEvent.click(screen.getByRole('button', { name: 'Próximo', exact: true }));
  expect(screen.queryByText('APEX: clase 1')).not.toBeInTheDocument();
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Clases/ }));
  expect(screen.getByText('0 de 3 clases completadas')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Editar APEX: clase 2' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Tarea' }), { target: { value: 'APEX: clase 2 - funciones' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));

  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: expect.arrayContaining([expect.objectContaining({ title: 'APEX: clase 2 - funciones', classNumber: 2, projectId: 'project-1' })]),
  })));
  fireEvent.click(screen.getByRole('button', { name: 'Curso', exact: true }));
  expect(await screen.findByText('APEX: clase 2 - funciones', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Editar APEX: clase 2 - funciones' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Activar apartado Clases' }));
  fireEvent.click(screen.getByRole('button', { name: 'Próximo', exact: true }));
  expect(screen.getByText('APEX: clase 2 - funciones')).toBeInTheDocument();
});

test('Pomodoro por tareas completa y actualiza una tarea guardada', async () => {
  localStorage.setItem('foco-pomodoro-tasks-mode', 'true');
  const task = { id: 'saved-task', title: 'Preparar parcial', projectId: '', date: localToday(), priority: 'high', done: false };
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), tasks: [task] }, error: '', readOnly: false });
  await renderApp();
  fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true }));
  fireEvent.click(screen.getAllByRole('checkbox', { name: 'Activar apartado' })[0]);
  fireEvent.click(mainNavigation().getByRole('button', { name: 'Pomodoro' }));
  fireEvent.click(screen.getByRole('button', { name: 'Por tareas' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Usar una tarea guardada' }), { target: { value: 'saved-task' } });
  fireEvent.click(screen.getByRole('button', { name: 'Agregar a Pomodoro' }));
  expect(screen.getByLabelText('0 de 1 tareas completadas')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Completar Preparar parcial' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({
    tasks: [expect.objectContaining({ id: 'saved-task', done: true })],
    pomodoroSettings: expect.objectContaining({ mode: 'tasks' }),
  })));
});

test('Pomodoro pause freezes the remaining time instead of resetting it', async () => {
  jest.useFakeTimers();
  try {
    await renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true }));
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Activar apartado' })[0]);
    fireEvent.click(mainNavigation().getByRole('button', { name: 'Pomodoro' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Minutos de concentración' }), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar' }));
    act(() => { jest.advanceTimersByTime(10_000); });
    expect(screen.getByRole('timer')).toHaveTextContent('00:50');
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    expect(screen.getByRole('timer')).toHaveTextContent('00:50');
    act(() => { jest.advanceTimersByTime(5_000); });
    expect(screen.getByRole('timer')).toHaveTextContent('00:50');
  } finally {
    jest.useRealTimers();
  }
});

test('el contador de bloques usa los ciclos configurados y no cambia al completar tareas', async () => {
  const date = new Date();
  const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const focusBlocks = Array.from({ length: 6 }, (_, index) => ({ id: `block-${index + 1}`, date: dateKey, title: `Bloque ${index + 1}`, note: '', priority: 'none', done: false }));
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), pomodoroSettings: { mode: 'blocks', focusMinutes: 25, breakMinutes: 5 }, focusBlocks }, error: '', readOnly: false });
  await renderApp();
  fireEvent.click(screen.getByRole('button', { name: 'Configuración', exact: true }));
  fireEvent.click(screen.getAllByRole('checkbox', { name: 'Activar apartado' })[0]);
  fireEvent.click(mainNavigation().getByRole('button', { name: 'Pomodoro' }));
  expect(screen.getByLabelText('Bloque 1 de 5')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Completar Bloque 1' }));
  expect(screen.getByLabelText('Bloque 1 de 5')).toBeInTheDocument();
});

test('la primera vez, la bienvenida guía en cuatro pasos, guarda el nombre y no vuelve a aparecer', async () => {
  localStorage.removeItem('foco-welcome-seen');
  const app = await renderApp();
  const dialog = await screen.findByRole('dialog', { name: 'Bienvenida a Tramo' });
  fireEvent.change(within(dialog).getByPlaceholderText('Tu nombre'), { target: { value: 'Gonza' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
  expect(within(dialog).getByRole('heading', { name: 'Así está armado' })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
  fireEvent.click(within(dialog).getByRole('button', { name: 'Siguiente' }));
  expect(within(dialog).getByRole('heading', { name: 'Estás probando una beta' })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Entrar a Tramo' }));
  expect(screen.queryByRole('dialog', { name: 'Bienvenida a Tramo' })).not.toBeInTheDocument();
  expect(localStorage.getItem('foco-welcome-seen')).toBe('yes');
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Gonza' })));
  app.unmount();
  await renderApp();
  expect(screen.queryByRole('dialog', { name: 'Bienvenida a Tramo' })).not.toBeInTheDocument();
});
test('al actualizar se muestran las novedades una sola vez y el manual se abre desde ahí', async () => {
  localStorage.setItem('foco-whatsnew-seen-version', '1.8.3');
  window.nexo.openManual = jest.fn(() => Promise.resolve({ ok: true, value: true }));
  const app = await renderApp();
  const dialog = await screen.findByRole('dialog', { name: /Novedades de Tramo/ });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Abrir el manual (PDF)' }));
  expect(window.nexo.openManual).toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Entendido' }));
  expect(screen.queryByRole('dialog', { name: /Novedades de Tramo/ })).not.toBeInTheDocument();
  app.unmount();
  await renderApp();
  expect(screen.queryByRole('dialog', { name: /Novedades de Tramo/ })).not.toBeInTheDocument();
});

test('Calendario en Proyectos muestra las tareas por fecha y permite completar, crear y mover', async () => {
  const dateKey = localToday();
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [{ id: 'p1', name: 'Tesis', description: '', notes: '', color: 'sage', links: [], parentId: null }], tasks: [
    { id: 't1', title: 'Entregar informe', projectId: 'p1', date: dateKey, done: false, priority: 'high' },
    { id: 't2', title: 'Comprar pan', projectId: '', date: '', done: false, priority: 'none' },
  ] }, error: '', readOnly: false });
  await renderApp();
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Calendario/ }));
  const side = within(await screen.findByRole('complementary', { name: 'Tareas del día' }, { timeout: 5000 }));
  expect(side.getByText('Entregar informe')).toBeInTheDocument();
  // la celda de hoy cuenta la tarea pendiente
  expect(screen.getByRole('gridcell', { selected: true })).toHaveAccessibleName(/1 pendiente/);
  fireEvent.click(side.getByRole('checkbox', { name: 'Completar Entregar informe' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: expect.arrayContaining([expect.objectContaining({ id: 't1', done: true })]) })));
  fireEvent.change(side.getByRole('textbox', { name: 'Nueva tarea para este día' }), { target: { value: 'Llamar al banco' } });
  fireEvent.click(side.getByRole('button', { name: 'Agregar' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: expect.arrayContaining([expect.objectContaining({ title: 'Llamar al banco', date: dateKey, done: false })]) })));
  fireEvent.click(side.getByRole('button', { name: 'Mover Comprar pan a este día' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: expect.arrayContaining([expect.objectContaining({ id: 't2', date: dateKey })]) })));
});

test('Calendario, dentro de Proyectos, cambia de mes y filtra por carpeta', async () => {
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [{ id: 'p1', name: 'Tesis', description: '', notes: '', color: 'sage', links: [], parentId: null }], tasks: [
    { id: 't1', title: 'Entregar informe', projectId: 'p1', date: localToday(), done: false, priority: 'none' },
    { id: 't2', title: 'Pagar la luz', projectId: '', date: localToday(), done: false, priority: 'none' },
  ] }, error: '', readOnly: false });
  await renderApp();
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Proyectos/ }));
  fireEvent.click(within(await screen.findByRole('group', { name: 'Vista de proyectos' }, { timeout: 5000 })).getByRole('button', { name: 'Calendario' }));
  const side = within(screen.getByRole('complementary', { name: 'Tareas del día' }));
  expect(side.getByText('Pagar la luz')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por carpeta' }), { target: { value: 'p1' } });
  expect(side.queryByText('Pagar la luz')).not.toBeInTheDocument();
  expect(side.getByText('Entregar informe')).toBeInTheDocument();
  const monthTitle = screen.getByRole('heading', { level: 2, name: /\d{4}$/ }).textContent;
  fireEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }));
  expect(screen.getByRole('heading', { level: 2, name: /\d{4}$/ }).textContent).not.toBe(monthTitle);
  fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));
  expect(screen.getByRole('heading', { level: 2, name: /\d{4}$/ }).textContent).toBe(monthTitle);
});

test('Calendario: las metas se activan a pedido, se eligen desde hoy, dibujan el contorno y no se solapan', async () => {
  const plus = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  await renderApp();
  // el apartado Calendario del menú NO tiene metas: solo el calendario de Proyectos
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Calendario/ }));
  await screen.findByRole('complementary', { name: 'Tareas del día' }, { timeout: 5000 });
  expect(screen.queryByRole('switch', { name: 'Activar metas' })).not.toBeInTheDocument();
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Proyectos/ }));
  fireEvent.click(within(await screen.findByRole('group', { name: 'Vista de proyectos' }, { timeout: 5000 })).getByRole('button', { name: 'Calendario' }));
  await screen.findByRole('complementary', { name: 'Tareas del día' }, { timeout: 5000 });
  // desactivadas por defecto: sin panel ni contornos
  expect(screen.queryByRole('region', { name: 'Metas' })).not.toBeInTheDocument();
  expect(screen.queryAllByTestId('goal-outline')).toHaveLength(0);
  fireEvent.click(screen.getByRole('switch', { name: 'Activar metas' }));
  expect(localStorage.getItem('foco-goals-enabled')).toBe('yes');
  const goals = within(screen.getByRole('region', { name: 'Metas' }));
  expect(goals.queryByLabelText('Inicio de la meta')).not.toBeInTheDocument(); // el formulario está plegado
  fireEvent.click(goals.getByRole('button', { name: 'Nueva meta' }));
  expect(goals.getByLabelText('Inicio de la meta')).toHaveAttribute('min', plus(0));
  // el inicio no puede estar en el pasado
  fireEvent.change(goals.getByLabelText('Inicio de la meta'), { target: { value: plus(-2) } });
  fireEvent.change(goals.getByLabelText('Fin de la meta'), { target: { value: plus(3) } });
  fireEvent.click(goals.getByRole('button', { name: 'Crear meta' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('desde hoy en adelante');
  expect(window.nexo.saveWorkspace).not.toHaveBeenCalledWith(expect.objectContaining({ goals: expect.arrayContaining([expect.anything()]) }));
  // meta válida
  fireEvent.change(goals.getByLabelText('Nombre de la meta'), { target: { value: 'Entrega final' } });
  fireEvent.change(goals.getByLabelText('Inicio de la meta'), { target: { value: plus(0) } });
  fireEvent.click(goals.getByRole('button', { name: 'Crear meta' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ goals: [expect.objectContaining({ name: 'Entrega final', start: plus(0), end: plus(3) })] })));
  expect(screen.getAllByTestId('goal-outline').length).toBeGreaterThanOrEqual(1);
  expect(screen.getByRole('gridcell', { selected: true })).toHaveAccessibleName(/Meta: Entrega final/);
  // sin solapamientos (el formulario se pliega al crear)
  expect(goals.queryByLabelText('Inicio de la meta')).not.toBeInTheDocument();
  fireEvent.click(goals.getByRole('button', { name: 'Nueva meta' }));
  fireEvent.change(goals.getByLabelText('Fin de la meta'), { target: { value: plus(8) } });
  fireEvent.click(goals.getByRole('button', { name: 'Crear meta' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Ya hay una meta en esas fechas');
  // el fin se puede correr hacia adelante; el inicio queda fijo
  fireEvent.change(goals.getByLabelText('Fin de Entrega final'), { target: { value: plus(5) } });
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ goals: [expect.objectContaining({ start: plus(0), end: plus(5) })] })));
  expect(goals.getByText(/Inicio fijo/)).toBeInTheDocument();
  fireEvent.click(goals.getByRole('button', { name: 'Cancelar' }));
  expect(goals.queryByLabelText('Inicio de la meta')).not.toBeInTheDocument();
  fireEvent.click(goals.getByRole('button', { name: 'Eliminar meta Entrega final' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ goals: [] })));
  expect(screen.queryAllByTestId('goal-outline')).toHaveLength(0);
});

// ---- Videos y guardado ----
const videoFolder = { id: 'folder-1', name: 'Clases' };
const videoItem = (extra = {}) => ({ id: 'video-1', title: 'Clase de química', url: 'https://example.com/quimica', folderId: 'folder-1', ...extra });
const withVideos = (videos = [videoItem()], videoFolders = [videoFolder]) => window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), videos, videoFolders }, error: '', readOnly: false });
const openVideos = async () => { fireEvent.click(mainNavigation().getByRole('button', { name: 'Videos' })); await screen.findByRole('button', { name: 'Agregar video' }); };
const lastSaved = () => window.nexo.saveWorkspace.mock.calls.at(-1)[0];

test('Videos muestra las carpetas con su cantidad y entra a una carpeta', async () => {
  withVideos([videoItem(), videoItem({ id: 'video-2', title: 'Sin carpeta', folderId: '' })]);
  await renderApp(); await openVideos();
  const cards = within(screen.getByLabelText('Carpetas de videos'));
  expect(cards.getByRole('button', { name: /Todos los videos/ })).toHaveTextContent('2 videos');
  expect(cards.getByRole('button', { name: /Clases/ })).toHaveTextContent('1 video');
  expect(cards.getByRole('button', { name: /Sin carpeta/ })).toHaveTextContent('1 video');
  expect(cards.getByRole('button', { name: /Vistos/ })).toHaveTextContent('Vacía');
  fireEvent.click(cards.getByRole('button', { name: /Clases/ }));
  expect(await screen.findByRole('heading', { name: 'Clases' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Clase de química' })).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Sin carpeta', level: 3 })).not.toBeInTheDocument();
});

test('Videos guarda un enlace nuevo en la carpeta elegida', async () => {
  withVideos([]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: 'Agregar video' }));
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Clase de física' } });
  fireEvent.change(screen.getByLabelText('Dirección web'), { target: { value: 'https://example.com/fisica' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clases' }));
  fireEvent.click(screen.getByRole('button', { name: 'Guardar video' }));
  await waitFor(() => expect(lastSaved().videos).toEqual([expect.objectContaining({ title: 'Clase de física', url: 'https://example.com/fisica', folderId: 'folder-1' })]));
});

test('Videos no guarda direcciones que no sean http o https', async () => {
  withVideos([]);
  await renderApp(); await openVideos();
  const before = window.nexo.saveWorkspace.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Agregar video' }));
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Peligroso' } });
  fireEvent.change(screen.getByLabelText('Dirección web'), { target: { value: 'javascript:alert(1)' } });
  fireEvent.submit(screen.getByLabelText('Título').closest('form'));
  await waitFor(() => expect(window.nexo.saveWorkspace.mock.calls.length).toBe(before));
  expect(lastSaved().videos || []).toEqual([]);
});

test('Videos: marcar Visto lo guarda y la nota se escribe desde Vistos', async () => {
  withVideos();
  await renderApp(); await openVideos();
  fireEvent.click(within(screen.getByLabelText('Carpetas de videos')).getByRole('button', { name: /Clases/ }));
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Marcar Clase de química como visto' }));
  await waitFor(() => expect(lastSaved().videos[0].watched).toBe(true));
  fireEvent.click(screen.getByRole('button', { name: /Carpetas/ }));
  fireEvent.click(within(await screen.findByLabelText('Carpetas de videos')).getByRole('button', { name: /Vistos/ }));
  fireEvent.change(await screen.findByLabelText('Tu nota'), { target: { value: 'Era bait' } });
  await waitFor(() => expect(lastSaved().videos[0]).toEqual(expect.objectContaining({ watched: true, note: 'Era bait' })));
});

test('Videos: la nota solo se muestra en Vistos y se limita a 4000 caracteres', async () => {
  withVideos([videoItem({ watched: true, note: 'Útil' })]);
  await renderApp(); await openVideos();
  fireEvent.click(within(screen.getByLabelText('Carpetas de videos')).getByRole('button', { name: /Clases/ }));
  await screen.findByRole('heading', { name: 'Clase de química' });
  expect(screen.queryByLabelText('Tu nota')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Carpetas/ }));
  fireEvent.click(within(await screen.findByLabelText('Carpetas de videos')).getByRole('button', { name: /Vistos/ }));
  expect(await screen.findByLabelText('Tu nota')).toHaveValue('Útil');
  expect(screen.getByLabelText('Tu nota')).toHaveAttribute('maxlength', '4000');
});

test('Videos edita y elimina un video con confirmación', async () => {
  withVideos();
  await renderApp(); await openVideos();
  fireEvent.click(within(screen.getByLabelText('Carpetas de videos')).getByRole('button', { name: /Clases/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Editar Clase de química' }));
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Química 2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
  await waitFor(() => expect(lastSaved().videos[0].title).toBe('Química 2'));
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar Química 2' }));
  expect(lastSaved().videos).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar', exact: true }));
  await waitFor(() => expect(lastSaved().videos).toEqual([]));
});

test('Videos crea carpetas y rechaza nombres repetidos', async () => {
  withVideos([]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Nueva carpeta/ }));
  fireEvent.change(screen.getByLabelText('Nombre de la carpeta'), { target: { value: 'clases' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear carpeta' }));
  expect((await screen.findAllByRole('alert')).some(alert => alert.textContent.includes('Ya existe una carpeta con ese nombre.'))).toBe(true);
  fireEvent.change(screen.getByLabelText('Nombre de la carpeta'), { target: { value: 'Series' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear carpeta' }));
  await waitFor(() => expect(lastSaved().videoFolders.map(folder => folder.name)).toEqual(['Clases', 'Series']));
});

test('guardado: cada cambio se guarda y un error de disco se muestra', async () => {
  await renderApp();
  const create = () => within(document.querySelector('.create-composer')).getByRole('button', { name: /^Crear/ });
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea' }), { target: { value: 'Una' } });
  fireEvent.click(create());
  await waitFor(() => expect(lastSaved().tasks).toEqual([expect.objectContaining({ title: 'Una' })]));
  window.nexo.saveWorkspace.mockReturnValue({ ok: false, error: 'Disco lleno' });
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea' }), { target: { value: 'Dos' } });
  fireEvent.click(create());
  expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent('Disco lleno');
});
test('guardado: si saveWorkspace lanza una excepción, la app avisa sin cerrarse', async () => {
  window.nexo.saveWorkspace.mockImplementation(() => { throw new Error('boom'); });
  await renderApp();
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron guardar los cambios');
});

test('Configuración ofrece instalar Tramo como app cuando el navegador lo permite', async () => {
  await renderApp();
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Configuración/ }));
  expect(screen.queryByRole('button', { name: 'Instalar Tramo' })).not.toBeInTheDocument();
  const prompt = jest.fn();
  const event = new Event('beforeinstallprompt', { cancelable: true });
  event.prompt = prompt;
  event.userChoice = Promise.resolve({ outcome: 'accepted' });
  act(() => { window.dispatchEvent(event); });
  expect(event.defaultPrevented).toBe(true);
  fireEvent.click(await screen.findByRole('button', { name: 'Instalar Tramo' }));
  expect(prompt).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Instalar Tramo' })).not.toBeInTheDocument());
});

const projectFixture = (extra = {}) => ({ id: 'p1', name: 'Gestión', description: 'Plan de trabajo', notes: '', notesList: [], color: 'sage', links: [], parentId: null, ...extra });
const openProjectNamed = async name => {
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Proyectos/ }));
  const matches = await screen.findAllByRole('button', { name: new RegExp(`^${name}`) }, { timeout: 5000 });
  fireEvent.click(matches.find(button => button.classList.contains('folder-card')) || matches[0]);
  return screen.findByRole('region', { name: 'Vista general del proyecto' }, { timeout: 5000 });
};
const tomorrowKey = () => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('Proyecto vacío: solo tareas y chips de descubrimiento; las tarjetas aparecen al crear el primer elemento', async () => {
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [projectFixture()] }, error: '', readOnly: false });
  await renderApp();
  await openProjectNamed('Gestión');
  expect(screen.queryByRole('region', { name: 'Subcarpetas' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Notas del proyecto' })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Contexto' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '+ Crear subcarpeta' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '+ Archivo o enlace' })).toBeInTheDocument();
  // el banner guía se puede ocultar y no vuelve
  expect(screen.getByRole('note')).toHaveTextContent('Un espacio que crece con tu proyecto');
  fireEvent.click(screen.getByRole('button', { name: 'Ocultar sugerencia' }));
  expect(screen.queryByRole('note')).not.toBeInTheDocument();
  expect(localStorage.getItem('tramo-project-banner-dismissed')).toBe('yes');
  // primera nota: aparece su tarjeta con pestañas y el chip desaparece
  fireEvent.click(screen.getByRole('button', { name: '+ Nueva nota .md' }));
  const notes = within(await screen.findByRole('region', { name: 'Notas del proyecto' }));
  expect(screen.queryByRole('button', { name: '+ Nueva nota .md' })).not.toBeInTheDocument();
  expect(notes.getByRole('tab', { name: /Nota 1/ })).toHaveAttribute('aria-selected', 'true');
  fireEvent.change(notes.getByRole('textbox', { name: 'Contenido de la nota' }), { target: { value: '# Ideas' } });
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ projects: [expect.objectContaining({ notesList: [expect.objectContaining({ content: '# Ideas', format: 'md' })] })] })));
  fireEvent.click(notes.getByRole('button', { name: 'Nueva nota' }));
  expect(notes.getAllByRole('tab')).toHaveLength(2);
}, 30000);

test('Proyecto con subcarpetas: filtra las tareas, muestra el filtro en el breadcrumb y cambia la fecha con un clic', async () => {
  const today = localToday();
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [projectFixture(), projectFixture({ id: 's1', name: 'Desarrollo', parentId: 'p1', color: 'lavender' })], tasks: [
    { id: 't1', title: 'Tarea general', projectId: 'p1', date: '', done: false, priority: 'none' },
    { id: 't2', title: 'Tarea de desarrollo', projectId: 's1', date: today, done: false, priority: 'none' },
    { id: 't3', title: 'Tarea hecha', projectId: 'p1', date: '', done: true, priority: 'none' },
  ] }, error: '', readOnly: false });
  await renderApp();
  await openProjectNamed('Gestión');
  const subfolders = within(screen.getByRole('region', { name: 'Subcarpetas' }));
  expect(screen.getByText('Tarea general')).toBeInTheDocument();
  expect(screen.getByText('Tarea de desarrollo')).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Progreso' })).getByText('1 de 3')).toBeInTheDocument();
  // filtro vivo por subcarpeta
  fireEvent.click(subfolders.getByRole('button', { name: /^Desarrollo/ }));
  expect(subfolders.getByRole('button', { name: /^Desarrollo/ })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByText('Tarea general')).not.toBeInTheDocument();
  expect(screen.getByText('Tarea de desarrollo')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Subcarpeta de la tarea' })).toHaveValue('s1');
  // reprogramar en un clic: Hoy → Mañana → Sin fecha
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar la fecha de Tarea de desarrollo' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: expect.arrayContaining([expect.objectContaining({ id: 't2', date: tomorrowKey() })]) })));
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar la fecha de Tarea de desarrollo' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: expect.arrayContaining([expect.objectContaining({ id: 't2', date: '' })]) })));
  // quitar el filtro desde el breadcrumb
  fireEvent.click(screen.getByRole('button', { name: 'Quitar el filtro de subcarpeta' }));
  expect(screen.getByText('Tarea general')).toBeInTheDocument();
  expect(subfolders.getByRole('button', { name: /^Desarrollo/ })).toHaveAttribute('aria-pressed', 'false');
}, 30000);

test('Proyecto: crear tareas con fecha y subcarpeta, y varias a la vez', async () => {
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [projectFixture(), projectFixture({ id: 's1', name: 'Diseño', parentId: 'p1' })] }, error: '', readOnly: false });
  await renderApp();
  await openProjectNamed('Gestión');
  fireEvent.change(screen.getByRole('textbox', { name: 'Nueva tarea del proyecto' }), { target: { value: 'Definir paleta' } });
  fireEvent.click(screen.getByRole('button', { name: 'Mañana' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Subcarpeta de la tarea' }), { target: { value: 's1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear tarea' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: [expect.objectContaining({ title: 'Definir paleta', projectId: 's1', date: tomorrowKey() })] })));
  fireEvent.click(screen.getByRole('button', { name: 'Varias tareas' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Lista de tareas del proyecto' }), { target: { value: '- Uno\n- Dos\n3. Tres' } });
  fireEvent.click(screen.getByRole('button', { name: 'Crear 3 tareas' }));
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ tasks: expect.arrayContaining([expect.objectContaining({ title: 'Uno' }), expect.objectContaining({ title: 'Dos' }), expect.objectContaining({ title: 'Tres' })]) })));
  // Cronograma: agrupa por fecha
  fireEvent.click(screen.getByRole('tab', { name: 'Cronograma' }));
  expect(within(screen.getByRole('region', { name: 'Mañana' })).getByText('Definir paleta')).toBeInTheDocument();
}, 30000);

test('Proyecto con muchas tareas: agrupa por subcarpeta, busca y muestra más de a poco', async () => {
  const web = projectFixture({ id: 's1', name: 'Web', parentId: 'p1' });
  const tasks = [
    ...Array.from({ length: 20 }, (_, i) => ({ id: 'g' + i, title: 'Tarea ' + (i + 1), projectId: 'p1', date: '', done: false, priority: 'none' })),
    ...Array.from({ length: 6 }, (_, i) => ({ id: 'w' + i, title: 'Web ' + (i + 1), projectId: 's1', date: '', done: false, priority: 'none' })),
  ];
  window.nexo.readWorkspace.mockReturnValue({ data: { ...empty(), projects: [projectFixture(), web], tasks }, error: '', readOnly: false });
  await renderApp();
  await openProjectNamed('Gestión');
  const titles = region => within(region).queryAllByRole('button', { name: /^Editar nombre:/ });
  // más de 10 pendientes y hay subfolders: entra agrupada, y compacta sola (más de 15)
  expect(document.querySelector('.po-tasklist')).toHaveClass('is-compact');
  const general = screen.getByRole('region', { name: 'General' });
  expect(titles(general)).toHaveLength(8);
  fireEvent.click(within(general).getByRole('button', { name: /Mostrar 12 más/ }));
  expect(titles(general)).toHaveLength(20);
  // se puede plegar un grupo
  fireEvent.click(within(screen.getByRole('region', { name: 'Web' })).getByRole('button', { expanded: true }));
  expect(titles(screen.getByRole('region', { name: 'Web' }))).toHaveLength(0);
  // vista en lista: de entrada 15 y el resto a pedido
  fireEvent.click(screen.getByRole('button', { name: 'Lista' }));
  expect(screen.queryByRole('region', { name: 'General' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /^Editar nombre:/ })).toHaveLength(15);
  fireEvent.click(screen.getByRole('button', { name: /Mostrar 11 más/ }));
  expect(screen.getAllByRole('button', { name: /^Editar nombre:/ })).toHaveLength(26);
  // búsqueda
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar tareas del proyecto' }), { target: { value: 'web 3' } });
  expect(screen.getByRole('status')).toHaveTextContent('1 de 26');
  expect(screen.getAllByRole('button', { name: /^Editar nombre:/ })).toHaveLength(1);
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar tareas del proyecto' }), { target: { value: 'zzz' } });
  expect(screen.getByText(/Nada coincide con/)).toBeInTheDocument();
  // modo compacto: se puede apagar
  fireEvent.click(screen.getByRole('button', { name: 'Compacta' }));
  expect(document.querySelector('.po-tasklist')).not.toHaveClass('is-compact');
}, 30000);

test('Videos abre un detalle con canal y guarda el comentario en Markdown mientras se escribe', async () => {
  withVideos([videoItem({ channel: 'Khan Academy' })]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Todos los videos/ }));
  expect(screen.getByText('Khan Academy')).toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Clase de química' }));
  expect(screen.getByRole('heading', { level: 2, name: /Clase de química/ })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'Academia' } });
  fireEvent.change(screen.getByLabelText('Comentario (Markdown)'), { target: { value: '# Resumen\n- **Útil**' } });
  await waitFor(() => expect(lastSaved().videos).toEqual([expect.objectContaining({ id: 'video-1', channel: 'Academia', note: '# Resumen\n- **Útil**' })]));
  fireEvent.click(screen.getByRole('button', { name: 'Vista previa' }));
  expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
});

test('Videos pasa al video siguiente y anterior desde el detalle sin perder lo escrito', async () => {
  withVideos([videoItem(), videoItem({ id: 'video-2', title: 'Clase de física' })]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Todos los videos/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Clase de química' }));
  expect(screen.getByText('1 de 2')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Comentario (Markdown)'), { target: { value: 'Repasar' } });
  fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
  expect(screen.getByText('2 de 2')).toBeInTheDocument();
  expect(screen.getByLabelText('Título')).toHaveValue('Clase de física');
  expect(screen.getByLabelText('Comentario (Markdown)')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: /Anterior/ }));
  expect(screen.getByLabelText('Título')).toHaveValue('Clase de química');
  expect(screen.getByLabelText('Comentario (Markdown)')).toHaveValue('Repasar');
});

test('Videos inserta una marca de tiempo en el comentario', async () => {
  withVideos([videoItem({ note: 'Idea' })]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Todos los videos/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Clase de química' }));
  fireEvent.click(screen.getByRole('button', { name: '+ Insertar tiempo' }));
  expect(screen.getByLabelText('Comentario (Markdown)')).toHaveValue('Idea\n[00:00] ');
});

const youTubeMessage = (frame, info) => act(() => { window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ event: 'infoDelivery', info }), origin: 'https://www.youtube-nocookie.com', source: frame.contentWindow })); });

test('Tramo Web muestra la línea de tiempo con la duración que informa el reproductor y marca el tiempo en el comentario', async () => {
  window.nexo.isWeb = true;
  withVideos([videoItem({ url: 'https://www.youtube.com/watch?v=abcdefg1234', note: 'Idea' })]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Todos los videos/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Clase de química' }));
  const frame = screen.getByTitle('Reproductor de YouTube');
  expect(frame).toHaveAttribute('src', expect.stringContaining('https://www.youtube-nocookie.com/embed/abcdefg1234?enablejsapi=1'));
  expect(screen.getByText('Buscando la duración del video…')).toBeInTheDocument();
  youTubeMessage(frame, { duration: 1122.4, currentTime: 0, playerState: 5 });
  expect(await screen.findByText('00:00 / 18:42')).toBeInTheDocument();
  await waitFor(() => expect(lastSaved().videos).toEqual([expect.objectContaining({ id: 'video-1', duration: 1122 })]));
  const slider = screen.getByRole('slider', { name: 'Posición en el video' });
  fireEvent.keyDown(slider, { key: 'ArrowRight' });
  fireEvent.keyDown(slider, { key: 'ArrowRight' });
  expect(screen.getByText('00:10 / 18:42')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '+ Marcar acá' }));
  expect(screen.getByLabelText('Comentario (Markdown)')).toHaveValue('Idea\n[00:10] ');
  expect(screen.getByRole('button', { name: 'Ir a 00:10' })).toBeInTheDocument();
}, 30000);

test('El reproductor ignora mensajes que no vienen de YouTube', async () => {
  window.nexo.isWeb = true;
  withVideos([videoItem({ url: 'https://www.youtube.com/watch?v=abcdefg1234' })]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Todos los videos/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Clase de química' }));
  const frame = screen.getByTitle('Reproductor de YouTube');
  act(() => { window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ info: { duration: 999 } }), origin: 'https://evil.example', source: frame.contentWindow })); });
  expect(screen.getByText('Buscando la duración del video…')).toBeInTheDocument();
}, 30000);

test('Si YouTube no deja incrustar el video, avisa y ofrece abrirlo afuera', async () => {
  window.nexo.isWeb = true;
  withVideos([videoItem({ url: 'https://www.youtube.com/watch?v=abcdefg1234' })]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Todos los videos/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Clase de química' }));
  const frame = screen.getByTitle('Reproductor de YouTube');
  act(() => { window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ event: 'onError', info: 150 }), origin: 'https://www.youtube-nocookie.com', source: frame.contentWindow })); });
  expect(await screen.findByText(/no se puede reproducir acá/)).toBeInTheDocument();
  expect(screen.queryByTitle('Reproductor de YouTube')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Abrir video' })).toBeInTheDocument();
}, 30000);

test('Al estar listo el reproductor, arranca en silencio para averiguar la duración y lo frena al conocerla', async () => {
  window.nexo.isWeb = true;
  withVideos([videoItem({ url: 'https://www.youtube.com/watch?v=abcdefg1234' })]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Todos los videos/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Clase de química' }));
  const frame = screen.getByTitle('Reproductor de YouTube');
  const sent = [];
  frame.contentWindow.postMessage = message => sent.push(JSON.parse(message));
  act(() => { window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ event: 'onReady', info: null }), origin: 'https://www.youtube-nocookie.com', source: frame.contentWindow })); });
  expect(sent.filter(item => item.event === 'command').map(item => item.func)).toEqual(['mute', 'playVideo']);
  youTubeMessage(frame, { duration: 19, currentTime: 0.4 });
  expect(await screen.findByText('00:00 / 00:19')).toBeInTheDocument();
  expect(sent.filter(item => item.event === 'command').map(item => item.func)).toEqual(['mute', 'playVideo', 'pauseVideo', 'seekTo', 'unMute']);
}, 30000);

test('Tramo de escritorio no carga el reproductor ni muestra la línea de tiempo', async () => {
  withVideos([videoItem({ url: 'https://www.youtube.com/watch?v=abcdefg1234' })]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: /Todos los videos/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Clase de química' }));
  expect(screen.queryByTitle('Reproductor de YouTube')).not.toBeInTheDocument();
  expect(screen.queryByRole('slider')).not.toBeInTheDocument();
}, 30000);

const dropData = (types, values = {}) => ({ types, files: [], getData: type => values[type] || '' });

test('Videos acepta soltar un enlace y abre el modal para guardarlo', async () => {
  withVideos([]);
  await renderApp(); await openVideos();
  const area = document.querySelector('.videos-drop-target');
  const over = createEvent.dragOver(area, { dataTransfer: dropData(['text/uri-list', 'text/plain']) });
  fireEvent(area, over);
  expect(over.defaultPrevented).toBe(true);
  expect(await screen.findByText('Soltá acá para guardarlo')).toBeInTheDocument();
  fireEvent.drop(area, { dataTransfer: dropData(['text/uri-list', 'text/plain'], { 'text/uri-list': 'https://example.com/clase\n', 'text/plain': 'https://example.com/clase' }) });
  expect(await screen.findByRole('heading', { name: 'Guardar un video' })).toBeInTheDocument();
  expect(screen.getByLabelText('Dirección web')).toHaveValue('https://example.com/clase');
  expect(screen.queryByText('Soltá acá para guardarlo')).not.toBeInTheDocument();
}, 30000);

test('Videos avisa si lo que se suelta no es un enlace', async () => {
  withVideos([]);
  await renderApp(); await openVideos();
  fireEvent.drop(document.querySelector('.videos-drop-target'), { dataTransfer: dropData(['text/plain'], { 'text/plain': 'solo texto' }) });
  expect(await screen.findByText('Soltá un enlace http o https para agregar un video.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Guardar un video' })).not.toBeInTheDocument();
}, 30000);

test('Tramo Web completa título, canal y miniatura al pegar un enlace de YouTube', async () => {
  window.nexo.isWeb = true;
  window.fetch = jest.fn(async url => String(url).includes('oembed')
    ? { ok: true, json: async () => ({ title: 'Clase de física', author_name: 'Canal Uno', thumbnail_url: 'https://i.ytimg.com/vi/abc/hqdefault.jpg' }) }
    : { ok: true, blob: async () => new Blob([new Uint8Array(8)], { type: 'image/jpeg' }) });
  withVideos([]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: 'Agregar video' }));
  fireEvent.change(screen.getByLabelText('Dirección web'), { target: { value: 'https://www.youtube.com/watch?v=abc' } });
  await waitFor(() => expect(screen.getByLabelText('Título')).toHaveValue('Clase de física'));
  expect(screen.getByLabelText('Canal (opcional)')).toHaveValue('Canal Uno');
  expect(await screen.findByAltText('Vista previa de la miniatura')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Guardar video' }));
  await waitFor(() => expect(lastSaved().videos).toEqual([expect.objectContaining({ title: 'Clase de física', channel: 'Canal Uno', thumbnail: expect.stringMatching(/^data:image\/jpeg/) })]));
});

test('Tramo Offline no consulta internet al pegar un enlace de YouTube', async () => {
  window.fetch = jest.fn();
  withVideos([]);
  await renderApp(); await openVideos();
  fireEvent.click(screen.getByRole('button', { name: 'Agregar video' }));
  fireEvent.change(screen.getByLabelText('Dirección web'), { target: { value: 'https://www.youtube.com/watch?v=abc' } });
  await new Promise(resolve => setTimeout(resolve, 600));
  expect(window.fetch).not.toHaveBeenCalled();
});
