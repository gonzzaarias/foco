import { findTimestamps, formatTime } from './videoTime';

test('formatea tiempos con y sin horas', () => {
  expect(formatTime(0)).toBe('00:00');
  expect(formatTime(134)).toBe('02:14');
  expect(formatTime(3723)).toBe('1:02:03');
  expect(formatTime(-5)).toBe('00:00');
});

test('encuentra las marcas de tiempo del comentario con su texto', () => {
  const marks = findTimestamps('Intro\n[02:14] Regla de aire\n[1:02:03] Cierre\n[99:99] no vale');
  expect(marks).toEqual([{ seconds: 134, label: 'Regla de aire' }, { seconds: 3723, label: 'Cierre' }]);
});
