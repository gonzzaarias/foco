// Segundo plano y suspensión: cubierta inmediata, gracia configurable y bloqueo por hora real al volver.
import { App, activateProtection, bodyText, prepare, protectedSpace, rtl } from './leaksKit';

const { act, render, screen, waitFor } = rtl;
beforeEach(prepare);

test('segundo plano: cubierta inmediata, gracia respetada y bloqueo al volver pasado el tiempo', async () => {
  let now = Date.now(); const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
  await act(async () => { render(<App />); });
  await waitFor(() => expect(document.querySelector('[data-tour="nav-settings"]')).not.toBeNull()); // la app terminó de cargar
  await activateProtection();
  const setVisibility = state => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state }); document.dispatchEvent(new Event('visibilitychange')); };

  await act(async () => { setVisibility('hidden'); });
  expect(screen.getByTestId('protection-cover')).toBeInTheDocument();     // cubierta de inmediato
  now += 60 * 1000;                                                       // 1 minuto: dentro de la gracia de 2
  await act(async () => { setVisibility('visible'); });
  expect(screen.queryByTestId('protection-cover')).not.toBeInTheDocument();
  expect(protectedSpace.phase).toBe('unlocked');

  await act(async () => { setVisibility('hidden'); });
  now += 3 * 60 * 1000;                                                   // 3 minutos: pasa la gracia
  await act(async () => { setVisibility('visible'); });
  await waitFor(() => expect(protectedSpace.phase).toBe('locked'));
  await waitFor(() => expect(screen.queryByTestId('protection-cover')).not.toBeInTheDocument());
  expect(bodyText()).not.toContain('CANARIO');
  spy.mockRestore();
}, 90000);
