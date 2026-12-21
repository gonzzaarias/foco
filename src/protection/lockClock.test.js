import { DEFAULT_GRACE_MS, DEFAULT_INACTIVITY_MS, GRACE_OPTIONS_MS, INACTIVITY_OPTIONS_MS, createLockClock } from './lockClock';

const fakeTime = (start = 1000000) => { let t = start; return { now: () => t, advance: ms => { t += ms; }, set: value => { t = value; } }; };
const make = options => { const time = fakeTime(); return { time, clock: createLockClock({ now: time.now, ...options }) }; };

test('valores predeterminados: gracia de 2 minutos e inactividad de 5', () => {
  expect(DEFAULT_GRACE_MS).toBe(120000);
  expect(GRACE_OPTIONS_MS).toEqual([0, 30000, 60000, 120000, 300000, 900000]);
  expect(DEFAULT_INACTIVITY_MS).toBe(300000);
  const { clock } = make();
  expect(clock.graceMs).toBe(120000);
  expect(clock.inactivityMs).toBe(300000);
});

describe('inactividad', () => {
  test('no bloquea dentro del tiempo y bloquea al superarlo', () => {
    const { time, clock } = make({ inactivityMs: 60000 });
    time.advance(59000); expect(clock.check().lock).toBe(false);
    time.advance(2000); expect(clock.check()).toEqual({ lock: true, reason: 'inactivity' });
  });
  test('la actividad reinicia el contador', () => {
    const { time, clock } = make({ inactivityMs: 60000 });
    time.advance(50000); clock.activity();
    time.advance(50000); expect(clock.check().lock).toBe(false);
    time.advance(20000); expect(clock.check().lock).toBe(true);
  });
  test('sin actividad del usuario el tiempo corre aunque pasen otras cosas (ej. un Pomodoro): solo activity() lo reinicia', () => {
    const { time, clock } = make({ inactivityMs: 60000 });
    for (let i = 0; i < 7; i += 1) { time.advance(10000); expect(clock.check().lock).toBe(i >= 6); }
  });
  test('msUntilLock sirve para avisar 30 segundos antes', () => {
    const { time, clock } = make({ inactivityMs: 60000 });
    time.advance(45000);
    expect(clock.msUntilLock()).toBe(15000);
    time.advance(60000);
    expect(clock.msUntilLock()).toBe(0);
  });
  test('start() reinicia todo al desbloquear', () => {
    const { time, clock } = make({ inactivityMs: 60000 });
    time.advance(100000); clock.start();
    expect(clock.check().lock).toBe(false);
    expect(clock.msUntilLock()).toBe(60000);
  });
});

describe('segundo plano', () => {
  test('hide() pide la cubierta de inmediato', () => {
    const { clock } = make();
    expect(clock.hide()).toEqual({ cover: true, lockNow: false });
    expect(clock.isHidden()).toBe(true);
  });
  test('volver dentro de la gracia no bloquea', () => {
    const { time, clock } = make({ graceMs: 120000 });
    clock.hide(); time.advance(100000);
    expect(clock.show()).toEqual({ lock: false, reason: '' });
    expect(clock.isHidden()).toBe(false);
  });
  test('volver pasada la gracia bloquea', () => {
    const { time, clock } = make({ graceMs: 120000 });
    clock.hide(); time.advance(121000);
    expect(clock.show()).toEqual({ lock: true, reason: 'background' });
  });
  test('con 0 segundos se bloquea apenas pasa a segundo plano', () => {
    const { clock } = make({ graceMs: 0 });
    expect(clock.hide()).toEqual({ cover: true, lockNow: true });
  });
  test('cada opción de gracia respeta su límite exacto', () => {
    for (const grace of GRACE_OPTIONS_MS.filter(value => value > 0)) {
      const a = make({ graceMs: grace, inactivityMs: 1800000 }); a.clock.hide(); a.time.advance(grace); expect(a.clock.show().lock).toBe(false);
      const b = make({ graceMs: grace, inactivityMs: 1800000 }); b.clock.hide(); b.time.advance(grace + 1); expect(b.clock.show().lock).toBe(true);
    }
  });
  test('el tiempo en segundo plano cuenta para la inactividad', () => {
    const { time, clock } = make({ graceMs: 900000, inactivityMs: 300000 });
    clock.hide(); time.advance(400000);
    expect(clock.show()).toEqual({ lock: true, reason: 'inactivity' });
  });
  test('la actividad mientras está oculta no cuenta', () => {
    const { time, clock } = make({ graceMs: 900000, inactivityMs: 120000 });
    clock.hide(); time.advance(60000); clock.activity(); time.advance(70000);
    expect(clock.show().lock).toBe(true);
  });
  test('una suspensión larga (el dispositivo "duerme" sin ejecutar nada) se detecta al despertar por la hora real', () => {
    const { time, clock } = make({ graceMs: 120000 });
    clock.hide(); time.advance(8 * 3600 * 1000); // ocho horas sin ningún temporizador
    expect(clock.show().lock).toBe(true);
  });
  test('volver a la app cuenta como presencia y reinicia la inactividad', () => {
    const { time, clock } = make({ graceMs: 120000, inactivityMs: 300000 });
    time.advance(200000); clock.hide(); time.advance(60000); clock.show();
    time.advance(250000);
    expect(clock.check().lock).toBe(false);
  });
  test('mientras está oculta, check() no decide: espera al regreso', () => {
    const { time, clock } = make({ inactivityMs: 60000 });
    clock.hide(); time.advance(500000);
    expect(clock.check().lock).toBe(false);
  });
  test('ocultarse dos veces seguidas no mueve la hora de inicio', () => {
    const { time, clock } = make({ graceMs: 60000 });
    clock.hide(); time.advance(40000); clock.hide(); time.advance(40000);
    expect(clock.show().lock).toBe(true);
  });
  test('show() sin haber ocultado equivale a check()', () => {
    const { time, clock } = make({ inactivityMs: 60000 });
    time.advance(70000);
    expect(clock.show().lock).toBe(true);
  });
});

describe('reloj del sistema', () => {
  test('si la hora retrocede se toma como vencido, nunca como válido', () => {
    const { time, clock } = make();
    time.advance(-10000);
    expect(clock.check().lock).toBe(true);
    const other = make(); other.clock.hide(); other.time.advance(-5000);
    expect(other.clock.show().lock).toBe(true);
  });
});

describe('configuración', () => {
  test('solo acepta las opciones definidas; otros valores vuelven al predeterminado', () => {
    const { clock } = make({ graceMs: 12345, inactivityMs: 999 });
    expect(clock.graceMs).toBe(DEFAULT_GRACE_MS);
    expect(clock.inactivityMs).toBe(DEFAULT_INACTIVITY_MS);
    clock.configure({ graceMs: 30000, inactivityMs: INACTIVITY_OPTIONS_MS[0] });
    expect(clock.graceMs).toBe(30000);
    expect(clock.inactivityMs).toBe(60000);
    clock.configure({ graceMs: 7 });
    expect(clock.graceMs).toBe(DEFAULT_GRACE_MS);
  });
  test('cambiar el tiempo se aplica de inmediato', () => {
    const { time, clock } = make({ inactivityMs: 900000 });
    time.advance(120000); expect(clock.check().lock).toBe(false);
    clock.configure({ inactivityMs: 60000 }); expect(clock.check().lock).toBe(true);
  });
});
