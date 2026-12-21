// Confirmación al cambiar la contraseña, con la aplicación completa y el cifrado real.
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

test('Cambiar contraseña: exige repetirla; si no coincide no cambia nada; si coincide, solo sirve la nueva', async () => {
  await openApp();
  await activateProtection();
  const section = settingsSection();
  const field = name => within(section).getByLabelText(name);
  expect(field('Repetir contraseña')).toBeInTheDocument();
  const change = () => within(section).getByRole('button', { name: 'Cambiar contraseña' });

  type(field('Contraseña actual'), PASSWORD);
  type(field('Contraseña nueva'), NEW_PASSWORD);
  expect(change()).toBeDisabled();                         // sin repetirla no se puede enviar
  type(field('Repetir contraseña'), 'no es la misma 11');
  await click(change());
  expect(await within(section).findByText('Las contraseñas no coinciden.')).toBeInTheDocument();
  expect(within(section).queryByText('Contraseña cambiada.')).toBeNull();

  // Nada cambió: la contraseña anterior sigue abriendo.
  await lockFromSettings();
  await unlockAtProjectsGate(PASSWORD);
  await waitFor(() => expect(protectedSpace.phase).toBe('unlocked'), { timeout: 30000 });

  await goTo('settings');
  const again = settingsSection();
  const fill = name => within(again).getByLabelText(name);
  type(fill('Contraseña actual'), PASSWORD);
  type(fill('Contraseña nueva'), NEW_PASSWORD);
  type(fill('Repetir contraseña'), NEW_PASSWORD);
  await click(within(again).getByRole('button', { name: 'Cambiar contraseña' }));
  expect(await within(again).findByText('Contraseña cambiada.', {}, { timeout: 30000 })).toBeInTheDocument();
  expect(fill('Repetir contraseña').value).toBe('');      // los campos se limpian

  await lockFromSettings();
  const oldTry = await unlockAtProjectsGate(PASSWORD);
  expect(await within(oldTry).findByRole('alert')).toBeInTheDocument();
  expect(protectedSpace.phase).toBe('locked');
  type(within(oldTry).getByLabelText('Contraseña'), NEW_PASSWORD);
  await click(within(oldTry).getByRole('button', { name: 'Desbloquear' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('unlocked'), { timeout: 30000 });
});
