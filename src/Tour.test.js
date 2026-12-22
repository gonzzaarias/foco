import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { Tour } from './Tour';

const rectFor = (left, top) => ({ left, top, right: left + 120, bottom: top + 40, width: 120, height: 40, x: left, y: top, toJSON() {} });
let originalRect;
beforeEach(() => {
  originalRect = Element.prototype.getBoundingClientRect;
  // jsdom no calcula posiciones: los elementos con data-tour reciben una posición fija de prueba.
  Element.prototype.getBoundingClientRect = function rect() { return this.dataset && this.dataset.tour ? rectFor(20, 100) : originalRect.call(this); };
});
afterEach(() => { Element.prototype.getBoundingClientRect = originalRect; });

const Page = ({ ids = ['nav-today', 'nav-create', 'nav-projects', 'nav-calendar', 'account'], onClose = jest.fn() }) => <>
  {ids.map(id => <button key={id} data-tour={id}>{id}</button>)}
  <Tour onClose={onClose} />
</>;

test('recorre los pasos en orden y avisa que terminó', () => {
  const onClose = jest.fn();
  render(<Page onClose={onClose} />);
  const dialog = screen.getByRole('dialog', { name: 'Recorrido por Tramo' });
  expect(dialog).toHaveTextContent('1 de 5');
  expect(screen.getByRole('heading', { name: 'Hoy' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(screen.getByRole('heading', { name: 'Crear' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Atrás' }));
  expect(screen.getByRole('heading', { name: 'Hoy' })).toBeInTheDocument();
  for (let i = 0; i < 4; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(screen.getByRole('heading', { name: 'Tu perfil' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Listo' }));
  expect(onClose).toHaveBeenCalledWith(true);
});

test('Saltar y Escape cierran sin marcarlo como terminado', () => {
  const onClose = jest.fn();
  render(<Page onClose={onClose} />);
  fireEvent.click(screen.getByRole('button', { name: 'Saltar recorrido' }));
  expect(onClose).toHaveBeenLastCalledWith(false);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(2);
});

test('las flechas del teclado avanzan y retroceden', () => {
  render(<Page />);
  fireEvent.keyDown(document, { key: 'ArrowRight' });
  expect(screen.getByRole('heading', { name: 'Crear' })).toBeInTheDocument();
  fireEvent.keyDown(document, { key: 'ArrowLeft' });
  expect(screen.getByRole('heading', { name: 'Hoy' })).toBeInTheDocument();
});

test('omite los pasos cuyo elemento no está en pantalla', () => {
  render(<Page ids={['nav-today', 'account']} />);
  expect(screen.getByRole('dialog')).toHaveTextContent('1 de 2');
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
  expect(screen.getByRole('heading', { name: 'Tu perfil' })).toBeInTheDocument();
});

test('usa el equivalente móvil cuando el del menú lateral no se ve', () => {
  render(<Page ids={['mobile-today', 'mobile-create', 'mobile-settings']} />);
  expect(screen.getByRole('dialog')).toHaveTextContent('1 de 3');
});

test('sin ningún elemento visible, se cierra solo', () => {
  const onClose = jest.fn();
  render(<Page ids={[]} onClose={onClose} />);
  expect(onClose).toHaveBeenCalledWith(true);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('bloquea la pantalla de fondo: la ventana es modal', () => {
  render(<Page />);
  expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
});

describe('en la app', () => {
  const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  const saved = { name: 'Ana', projects: [], tasks: [], ideas: [] };
  const open = async () => {
    window.nexo = { readWorkspace: jest.fn(() => ({ data: saved, error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })) };
    await act(async () => { render(<App />); });
    return screen.findByRole('dialog', { name: 'Bienvenida a Tramo' });
  };
  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, 'crypto', { configurable: true, value: { randomUUID: () => 'test-id' } });
  });

  test('al terminar la bienvenida se ofrece el recorrido una sola vez', async () => {
    const welcome = await open();
    for (let i = 0; i < 3; i += 1) fireEvent.click(await screen.findByRole('button', { name: 'Siguiente' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar a Tramo' }));
    expect(welcome).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Recorrido por Tramo' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Saltar recorrido' }));
    expect(localStorage.getItem('tramo-tour-seen')).toBe('yes');
    expect(screen.queryByRole('dialog', { name: 'Recorrido por Tramo' })).not.toBeInTheDocument();
  });

  test('saltar la bienvenida no abre el recorrido', async () => {
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Saltar' }));
    await flush();
    expect(screen.queryByRole('dialog', { name: 'Recorrido por Tramo' })).not.toBeInTheDocument();
    expect(localStorage.getItem('foco-welcome-seen')).toBe('yes');
  });

  test('se puede repetir desde Configuración', async () => {
    localStorage.setItem('foco-welcome-seen', 'yes');
    localStorage.setItem('tramo-tour-seen', 'yes');
    localStorage.setItem('foco-whatsnew-seen-version', '1.10.0');
    localStorage.setItem('foco-intro-last-seen-date', (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })());
    window.nexo = { readWorkspace: jest.fn(() => ({ data: saved, error: '', readOnly: false })), saveWorkspace: jest.fn(() => ({ ok: true })) };
    await act(async () => { render(<App />); });
    fireEvent.click((await screen.findAllByRole('button', { name: 'Configuración' }))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Repetir el recorrido' }));
    expect(await screen.findByRole('dialog', { name: 'Recorrido por Tramo' })).toBeInTheDocument();
  });
});
