// Prueba de extremo a extremo con datos "canario": se siembran textos únicos en cada sección protegible y se comprueba que,
// con el espacio bloqueado, no aparecen en la pantalla, en el almacenamiento ni en las estructuras de navegación.
import { App, C, DATA_KEY, PASSWORD, activateProtection, bodyText, click, goTo, prepare, protectedSpace, rawIdb, rtl, within } from './leaksKit';

const { act, fireEvent, render, screen, waitFor } = rtl;
beforeEach(prepare);

test('de punta a punta: activar, bloquear sin filtraciones, ver las puertas y desbloquear', async () => {
  await act(async () => { render(<App />); });
  await waitFor(() => expect(bodyText()).toContain(C.general));
  expect(bodyText()).toContain(C.task);                       // antes de proteger, todo se ve

  const code = await activateProtection();
  expect(code.length).toBeGreaterThan(20);
  // Activación: la copia sin cifrar desapareció y en el almacenamiento cifrado no hay nada legible de lo protegido.
  expect(localStorage.getItem(DATA_KEY)).toBeNull();
  await waitFor(async () => { const raw = await rawIdb(); for (const secret of [C.project, C.task, C.idea, C.learning, C.note]) expect(raw).not.toContain(secret); });
  expect(await rawIdb()).toContain(C.general);               // lo general sigue legible
  expect(JSON.stringify(Object.entries(localStorage))).not.toContain('CANARIO');

  // Bloqueo manual.
  await click(screen.getByRole('button', { name: 'Bloquear ahora' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('locked'));
  expect(bodyText()).not.toContain('CANARIO');               // ni siquiera en la pantalla de ajustes
  expect(screen.getByText(/Contenido protegido bloqueado/)).toBeInTheDocument();

  await goTo('today');
  expect(bodyText()).not.toContain('CANARIO'); expect(bodyText()).toContain(C.general);
  await goTo('projects');
  expect(await screen.findByText('Proyectos está protegido')).toBeInTheDocument();
  expect(bodyText()).not.toContain('CANARIO');
  await goTo('ideas');
  expect(await screen.findByText('Ideas está protegido')).toBeInTheDocument();
  expect(bodyText()).not.toContain('CANARIO');
  expect(JSON.stringify(Object.entries(localStorage))).not.toContain('CANARIO');
  expect(await rawIdb()).not.toContain(C.project);

  // Contraseña incorrecta y luego correcta, desde la puerta de la sección.
  const gate = document.querySelector('.protected-gate');
  fireEvent.change(within(gate).getByLabelText('Contraseña'), { target: { value: 'incorrecta' } });
  await click(within(gate).getByRole('button', { name: 'Desbloquear' }));
  expect(await within(gate).findByRole('alert')).toBeInTheDocument();
  expect(bodyText()).not.toContain('CANARIO');
  fireEvent.change(within(gate).getByLabelText('Contraseña'), { target: { value: PASSWORD } });
  await click(within(gate).getByRole('button', { name: 'Desbloquear' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('unlocked'), { timeout: 20000 });
  await waitFor(() => expect(bodyText()).toContain(C.idea));
  await goTo('today');
  expect(bodyText()).toContain(C.task);                      // lo protegido volvió
  await goTo('projects');
  await waitFor(() => expect(bodyText()).toContain(C.project));
}, 90000);
