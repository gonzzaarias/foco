// Bloqueo con cambios pendientes: la pantalla se cubre de inmediato y nunca se descarta nada sin una decisión explícita.
import { App, activateProtection, bodyText, click, prepare, protectedSpace, rtl, within } from './leaksKit';
import { setFlushProvider } from './index';

const { act, render, screen, waitFor } = rtl;
beforeEach(prepare);

test('si no se puede guardar, queda "bloqueo pendiente" con la pantalla cubierta; reintentar o descartar son decisiones explícitas', async () => {
  await act(async () => { render(<App />); });
  await waitFor(() => expect(document.querySelector('[data-tour="nav-settings"]')).not.toBeNull());
  await activateProtection();
  setFlushProvider(async () => ({ ok: false, error: 'No hay espacio para guardar.' }));

  await click(screen.getByRole('button', { name: 'Bloquear ahora' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('pending-lock'));
  expect(screen.getByTestId('protection-cover')).toBeInTheDocument();           // cubierta inmediata
  const dialog = document.querySelector('.protection-dialog');
  expect(within(dialog).getByText('No hay espacio para guardar.')).toBeInTheDocument();
  expect(protectedSpace.isUnlocked()).toBe(true);                               // las claves siguen: no se perdió nada

  // Reintentar con el guardado todavía fallando: sigue pendiente.
  await click(within(dialog).getByRole('button', { name: 'Reintentar' }));
  expect(protectedSpace.phase).toBe('pending-lock');

  // Ahora el guardado funciona: reintentar bloquea de verdad.
  setFlushProvider(async () => ({ ok: true }));
  await click(within(document.querySelector('.protection-dialog')).getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(protectedSpace.phase).toBe('locked'));
  expect(bodyText()).not.toContain('CANARIO');
  expect(screen.queryByTestId('protection-cover')).not.toBeInTheDocument();
}, 90000);
