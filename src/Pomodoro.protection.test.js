import { act, fireEvent, render, screen } from '@testing-library/react';
import Pomodoro from './Pomodoro';

const date = '2030-01-15';
const settings = { mode: 'tasks', focusMinutes: 1, breakMinutes: 1, blockCount: 5, showTaskInWidget: false };
const block = { id: 'b1', date, title: 'CANARIO-TAREA-9X', note: '', priority: 'none', done: false, taskId: 't1', concentrationSessions: 0 };

function setup(extra = {}) {
  const calls = { untracked: [], blocks: [] };
  const props = { date, settings, tasks: [], tasksModeEnabled: true, onSettingsChange: () => {}, onTaskToggle: () => {}, onBlocksChange: next => calls.blocks.push(next), onUntrackedFocus: id => calls.untracked.push(id), ...extra };
  const view = render(<Pomodoro {...props} blocks={[block]} />);
  return { calls, props, view };
}

test('si el bloque en curso deja de estar en pantalla (tarea protegida y bloqueada), la sesión va a la cola y no se muestra su título', () => {
  jest.useFakeTimers();
  try {
    const { calls, props, view } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar' }));
    // Se bloquea el espacio protegido: la aplicación quita el bloque de la pantalla mientras el temporizador sigue.
    view.rerender(<Pomodoro {...props} blocks={[]} />);
    expect(document.body.textContent).not.toContain('CANARIO');
    for (let second = 0; second < 61; second += 1) act(() => { jest.advanceTimersByTime(1000); }); // como en la app real: un tic por segundo
    expect(calls.untracked).toEqual(['b1']);                 // solo el identificador opaco
    expect(document.body.textContent).not.toContain('CANARIO');
  } finally { jest.useRealTimers(); }
});

test('si el bloque sigue visible se cuenta normalmente y no se usa la cola', () => {
  jest.useFakeTimers();
  try {
    const { calls } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar' }));
    for (let second = 0; second < 61; second += 1) act(() => { jest.advanceTimersByTime(1000); });
    expect(calls.untracked).toEqual([]);
    expect(calls.blocks.at(-1)).toEqual([expect.objectContaining({ id: 'b1', concentrationSessions: 1 })]);
  } finally { jest.useRealTimers(); }
});
