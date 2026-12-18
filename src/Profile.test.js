import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import App from './App';

// La aplicación lee el espacio de forma asincrónica antes de mostrarse.
async function renderApp() {
  let view;
  await act(async () => { view = render(<App />); });
  return view;
}
import { passwordStrength, photoFromFile, readProfile, writeProfile } from './profile';

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const empty = () => ({ name: '', projects: [], tasks: [], ideas: [] });
const mainNavigation = () => within(screen.getByRole('navigation', { name: 'Navegación principal' }));
let consoleError;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('foco-intro-last-seen-date', (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })());
  localStorage.setItem('foco-welcome-seen', 'yes');
  localStorage.setItem('foco-whatsnew-seen-version', '1.10.0');
  window.nexo = {
    readWorkspace: jest.fn(() => ({ data: empty(), error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true }))
  };
  // jsdom no implementa la recarga de la página: no afecta lo que se comprueba acá.
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => consoleError.mockRestore());

test('perfil: se guarda y se lee, y una foto inválida se descarta', async () => {
  expect(readProfile()).toEqual({ name: '', photo: '' });
  writeProfile({ name: 'Ana', photo: PHOTO });
  expect(readProfile()).toEqual({ name: 'Ana', photo: PHOTO });
  writeProfile({ photo: 'javascript:alert(1)' });
  expect(readProfile().photo).toBe('');
  localStorage.setItem('tramo-profile', '{no es json');
  expect(readProfile()).toEqual({ name: '', photo: '' });
});

test('fuerza de contraseña: mínimo de 8 y niveles orientativos', async () => {
  expect(passwordStrength('').level).toBe(0);
  expect(passwordStrength('corta').label).toMatch(/al menos 8/);
  expect(passwordStrength('sietete1').level).toBe(1);
  expect(passwordStrength('mi casa 1').level).toBe(1);
  expect(passwordStrength('mi casa 123').level).toBe(2);
  expect(passwordStrength('una frase larga').level).toBe(2);
  expect(passwordStrength('Una frase larga 2026!').level).toBe(3);
});

test('una foto que no es JPG, PNG o WebP se rechaza', async () => {
  await expect(photoFromFile(new File(['x'], 'nota.txt', { type: 'text/plain' }))).rejects.toThrow(/JPG, PNG o WebP/);
  await expect(photoFromFile(new File(['x'], 'dibujo.svg', { type: 'image/svg+xml' }))).rejects.toThrow(/JPG, PNG o WebP/);
});

test('app: el nombre guardado en el perfil completa el espacio nuevo y se muestra con su foto', async () => {
  writeProfile({ name: 'Ana', photo: PHOTO });
  const { container } = await renderApp();
  await waitFor(() => expect(window.nexo.saveWorkspace).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Ana' })));
  expect(container.querySelector('.account-name')).toHaveTextContent('Ana');
  expect(container.querySelector('.account .avatar img')).toHaveAttribute('src', PHOTO);
});

test('app: cambiar el nombre y quitar la foto en Configuración actualiza el perfil', async () => {
  writeProfile({ name: 'Ana', photo: PHOTO });
  await renderApp();
  fireEvent.click(mainNavigation().getByRole('button', { name: /^Configuración/ }));
  fireEvent.change(screen.getByLabelText('Tu nombre'), { target: { value: 'Ani' } });
  await waitFor(() => expect(readProfile().name).toBe('Ani'));
  fireEvent.click(screen.getByRole('button', { name: 'Quitar' }));
  await waitFor(() => expect(readProfile().photo).toBe(''));
});
