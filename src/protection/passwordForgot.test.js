// «Olvidé mi contraseña», con la aplicación completa y el cifrado real.
import { App, PASSWORD, activateProtection, bodyText, click, C, goTo, prepare, protectedSpace, rtl, within } from './leaksKit';

const { act, fireEvent, render, screen, waitFor } = rtl;
beforeEach(prepare);
jest.setTimeout(90000);

const NEW_PASSWORD = 'otra contraseña 77';
const type = (element, value) => fireEvent.change(element, { target: { value } });
const settingsSection = () => screen.getByRole('heading', { name: 'Proteger secciones' }).closest('.protection-settings');

async function openApp() {
  await act(async () => { render(<App />); });
  await waitFor(() => expect(bodyText()).toContain(C.general));
}
async function lockFromSettings() {
  await click(within(settingsSection()).getByRole('button', { name: 'Bloquear ahora' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('locked'));
}
async function unlockAtProjectsGate(password) {
  await goTo('projects');
  const gate = await waitFor(() => { const element = document.querySelector('.protected-gate'); expect(element).not.toBeNull(); return element; });
  type(within(gate).getByLabelText('Contraseña'), password);
  await click(within(gate).getByRole('button', { name: 'Desbloquear' }));
  return gate;
}

test('«Olvidé mi contraseña»: pide código, contraseña nueva y confirmación; desbloquea y el código sigue valiendo', async () => {
  await openApp();
  const code = await activateProtection();
  await lockFromSettings();

  await goTo('projects');
  const gate = await waitFor(() => { const element = document.querySelector('.protected-gate'); expect(element).not.toBeNull(); return element; });
  await click(within(gate).getByRole('button', { name: 'Olvidé mi contraseña' }));
  const form = within(gate).getByRole('form', { name: 'Restablecer contraseña' });
  expect(within(form).getByLabelText('Código de recuperación')).toBeInTheDocument();
  expect(within(form).getByLabelText(/^Contraseña nueva/)).toBeInTheDocument();
  expect(within(form).getByLabelText('Repetir contraseña')).toBeInTheDocument();

  // Si las contraseñas no coinciden, no se intenta nada y sigue bloqueado.
  type(within(form).getByLabelText('Código de recuperación'), code);
  type(within(form).getByLabelText(/^Contraseña nueva/), NEW_PASSWORD);
  type(within(form).getByLabelText('Repetir contraseña'), 'no es la misma 11');
  await click(within(form).getByRole('button', { name: 'Restablecer y desbloquear' }));
  expect(await within(form).findByText('Las contraseñas no coinciden.')).toBeInTheDocument();
  expect(protectedSpace.phase).toBe('locked');
  expect(bodyText()).not.toContain(C.project);

  // Un código equivocado no cambia nada.
  type(within(form).getByLabelText('Repetir contraseña'), NEW_PASSWORD);
  type(within(form).getByLabelText('Código de recuperación'), code.slice(0, -1) + (code.slice(-1) === 'A' ? 'B' : 'A'));
  await click(within(form).getByRole('button', { name: 'Restablecer y desbloquear' }));
  expect(await within(form).findByRole('alert')).toBeInTheDocument();
  expect(protectedSpace.phase).toBe('locked');

  // Con el código correcto: se verifica la contraseña nueva y se desbloquea con ella.
  type(within(form).getByLabelText('Código de recuperación'), code);
  await click(within(form).getByRole('button', { name: 'Restablecer y desbloquear' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('unlocked'), { timeout: 30000 });
  await waitFor(() => expect(bodyText()).toContain(C.project));

  // La contraseña vieja ya no sirve; la nueva sí; y el mismo código de recuperación sigue abriendo.
  await goTo('settings');
  await lockFromSettings();
  const oldTry = await unlockAtProjectsGate(PASSWORD);
  expect(await within(oldTry).findByRole('alert')).toBeInTheDocument();
  expect(protectedSpace.phase).toBe('locked');
  await click(within(oldTry).getByRole('button', { name: 'Usar código de recuperación' }));
  type(within(oldTry).getByLabelText('Código de recuperación'), code);
  await click(within(oldTry).getByRole('button', { name: 'Desbloquear' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('unlocked'), { timeout: 30000 });
  await goTo('settings');
  await lockFromSettings();
  await unlockAtProjectsGate(NEW_PASSWORD);
  await waitFor(() => expect(protectedSpace.phase).toBe('unlocked'), { timeout: 30000 });
});
