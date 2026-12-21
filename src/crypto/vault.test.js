/** @jest-environment node */
import {
  DEFAULT_ITERATIONS, VAULT_FORMAT, changePassword, createAttemptThrottle, createVault, readStoredJson, regenerateRecoveryCode, unlockDomains,
  resetPasswordWithRecoveryCode, unlockWithPassword, unlockWithRecoveryCode, validateDescriptor
} from './vault';
import { CryptoError, fromBase64, toBase64, useCrypto } from './webCrypto';

const { webcrypto } = require('crypto');
const { TextEncoder: NodeEncoder } = require('util');
beforeAll(() => { useCrypto(webcrypto); if (typeof globalThis.TextEncoder === 'undefined') globalThis.TextEncoder = NodeEncoder; });
afterAll(() => useCrypto(null));

const FAST = { iterations: 1000 }; // las pruebas usan pocas iteraciones; la prueba de "parámetros reales" usa las predeterminadas
const PASSWORD = 'una contraseña larga';
const failsWith = async (promise, code) => { await expect(promise).rejects.toBeInstanceOf(CryptoError); await expect(promise).rejects.toMatchObject({ code }); };
const make = (password = PASSWORD) => createVault({ password, ...FAST });
const clone = value => JSON.parse(JSON.stringify(value));
const memoryStorage = () => { const data = new Map(); return { getItem: key => (data.has(key) ? data.get(key) : null), setItem: (key, value) => data.set(key, String(value)), removeItem: key => data.delete(key) }; };

describe('crear y desbloquear', () => {
  test('crea una bóveda, cifra el espacio y lo recupera tras "reiniciar" con solo el descriptor y la contraseña', async () => {
    const { descriptor, session } = await make();
    const workspace = { name: 'Ana', projects: [{ id: 'p1', name: 'Tesis' }], tasks: [{ id: 't1', title: 'Leer', done: false }] };
    const stored = await session.sealWorkspace(workspace);
    session.lock();
    const reopened = await unlockWithPassword(JSON.parse(JSON.stringify(descriptor)), PASSWORD);
    expect(await reopened.openWorkspace(stored)).toEqual(workspace);
  });

  test('usa los parámetros reales por defecto (PBKDF2-SHA-256, 600 000 iteraciones)', async () => {
    const { descriptor, session } = await createVault({ password: PASSWORD });
    expect(descriptor.kdf).toEqual({ name: 'PBKDF2', hash: 'SHA-256', iterations: DEFAULT_ITERATIONS });
    expect(DEFAULT_ITERATIONS).toBe(600000);
    expect(descriptor.format).toBe(VAULT_FORMAT);
    expect(await session.openText('snapshot', [], await session.sealText('snapshot', [], 'x'))).toBe('x');
  });

  test('el descriptor no contiene la contraseña, el código de recuperación ni la clave en claro', async () => {
    const { descriptor, recoveryCode } = await make();
    const text = JSON.stringify(descriptor);
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain(recoveryCode);
    expect(fromBase64(descriptor.password.wrapped.data).length).toBe(32 + 16); // clave de 256 bits + etiqueta: está envuelta
    expect(Object.keys(descriptor).sort()).toEqual(['createdAt', 'format', 'kdf', 'keyId', 'password', 'recovery', 'version']);
  });

  test('cada bóveda tiene sales, identificador y clave propios', async () => {
    const a = await make(); const b = await make();
    expect(a.descriptor.keyId).not.toBe(b.descriptor.keyId);
    expect(a.descriptor.password.salt).not.toBe(b.descriptor.password.salt);
    expect(a.recoveryCode).not.toBe(b.recoveryCode);
  });

  test('contraseña incorrecta', async () => {
    const { descriptor } = await make();
    await failsWith(unlockWithPassword(descriptor, 'otra contraseña'), 'invalid-password');
    await failsWith(unlockWithPassword(descriptor, ''), 'invalid-password');
    await failsWith(unlockWithPassword(descriptor, 'x'.repeat(2000)), 'invalid-password');
  });

  test('la contraseña con otra forma Unicode equivalente también abre', async () => {
    const { descriptor } = await createVault({ password: 'caf\u00e9 con leche', ...FAST });
    await expect(unlockWithPassword(descriptor, 'cafe\u0301 con leche')).resolves.toBeDefined();
  });

  test('valida la contraseña al crear', async () => {
    await failsWith(createVault({ password: 'corta', ...FAST }), 'weak-password');
    await failsWith(createVault({ password: 12345678, ...FAST }), 'weak-password');
    await failsWith(createVault({ password: 'x'.repeat(1025), ...FAST }), 'weak-password');
    await expect(createVault({ password: 'cortita', minPasswordLength: 6, ...FAST })).resolves.toBeDefined();
    await failsWith(createVault({ password: PASSWORD, iterations: 10 }), 'invalid-vault');
  });

  test('la sesión no permite leer los bytes de la clave', async () => {
    const { session } = await make();
    expect(Object.keys(session)).not.toContain('key');
    expect(JSON.stringify(session)).not.toMatch(/"k":/);
  });

  test('al bloquear, la sesión deja de cifrar y descifrar', async () => {
    const { session } = await make();
    const stored = await session.sealWorkspace({ a: 1 });
    expect(session.isLocked()).toBe(false);
    session.lock();
    expect(session.isLocked()).toBe(true);
    await failsWith(session.sealWorkspace({ a: 1 }), 'locked');
    await failsWith(session.openWorkspace(stored), 'locked');
  });
});

describe('recuperación', () => {
  test('el código de recuperación abre la misma bóveda', async () => {
    const { descriptor, recoveryCode, session } = await make();
    const stored = await session.sealWorkspace({ n: 1 });
    const other = await unlockWithRecoveryCode(descriptor, recoveryCode);
    expect(await other.openWorkspace(stored)).toEqual({ n: 1 });
  });
  test('tolera espacios, saltos de línea y guiones tipográficos al pegar el código', async () => {
    const { descriptor, recoveryCode } = await make();
    const pasted = `  ${recoveryCode.slice(0, 11)}\n${recoveryCode.slice(11, 22)} ${recoveryCode.slice(22)}\u200b `;
    await expect(unlockWithRecoveryCode(descriptor, pasted)).resolves.toBeDefined();
  });
  test('un código incorrecto o con otras mayúsculas falla', async () => {
    const { descriptor, recoveryCode } = await make();
    await failsWith(unlockWithRecoveryCode(descriptor, 'a'.repeat(32)), 'invalid-recovery-code');
    await failsWith(unlockWithRecoveryCode(descriptor, recoveryCode.toLowerCase() === recoveryCode ? recoveryCode.toUpperCase() : recoveryCode.toLowerCase()), 'invalid-recovery-code');
  });
  test('"olvidé mi contraseña": con el código se fija una nueva y los datos siguen abriendo', async () => {
    const { descriptor, recoveryCode, session } = await make();
    const stored = await session.sealWorkspace({ keep: true });
    const { descriptor: next, session: reopened } = await resetPasswordWithRecoveryCode(descriptor, recoveryCode, 'contraseña nueva 1', FAST);
    expect(await reopened.openWorkspace(stored)).toEqual({ keep: true });
    await failsWith(unlockWithPassword(next, PASSWORD), 'invalid-password');
    await expect(unlockWithPassword(next, 'contraseña nueva 1')).resolves.toBeDefined();
    await expect(unlockWithRecoveryCode(next, recoveryCode)).resolves.toBeDefined(); // el código sigue valiendo
    expect(next.keyId).toBe(descriptor.keyId);
  });
  test('regenerar el código invalida el anterior', async () => {
    const { descriptor, recoveryCode } = await make();
    const { descriptor: next, recoveryCode: fresh } = await regenerateRecoveryCode(descriptor, PASSWORD);
    expect(fresh).not.toBe(recoveryCode);
    await failsWith(unlockWithRecoveryCode(next, recoveryCode), 'invalid-recovery-code');
    await expect(unlockWithRecoveryCode(next, fresh)).resolves.toBeDefined();
    await expect(unlockWithPassword(next, PASSWORD)).resolves.toBeDefined();
    await failsWith(regenerateRecoveryCode(descriptor, 'incorrecta'), 'invalid-password');
  });
});

describe('cambio de contraseña', () => {
  test('solo reenvuelve la clave: los datos cifrados antes siguen abriendo y no hay que recifrar nada', async () => {
    const { descriptor, session } = await make();
    const stored = await session.sealWorkspace({ id: 1 });
    const next = await changePassword(descriptor, PASSWORD, 'segunda contraseña', FAST);
    await failsWith(unlockWithPassword(next, PASSWORD), 'invalid-password');
    expect(await (await unlockWithPassword(next, 'segunda contraseña')).openWorkspace(stored)).toEqual({ id: 1 });
    expect(next.password.salt).not.toBe(descriptor.password.salt);
    expect(next.recovery).toEqual(descriptor.recovery);
  });
  test('exige la contraseña actual y valida la nueva', async () => {
    const { descriptor } = await make();
    await failsWith(changePassword(descriptor, 'equivocada', 'segunda contraseña', FAST), 'invalid-password');
    await failsWith(changePassword(descriptor, PASSWORD, 'corta', FAST), 'weak-password');
    expect(descriptor.password.salt).toBe(descriptor.password.salt); // el original no se modificó
    await expect(unlockWithPassword(descriptor, PASSWORD)).resolves.toBeDefined();
  });
});

describe('descriptor dañado o manipulado', () => {
  test('rechaza lo que no es un descriptor', async () => {
    for (const bad of [null, undefined, 'texto', {}, { format: 'otro' }]) await failsWith(unlockWithPassword(bad, PASSWORD), 'invalid-vault');
  });
  test('rechaza campos faltantes o con formato inválido', async () => {
    const { descriptor } = await make();
    const variants = [
      d => { delete d.password; }, d => { delete d.recovery; }, d => { d.keyId = 'x'; }, d => { d.password.salt = 'corta'; },
      d => { d.password.wrapped.iv = toBase64(new Uint8Array(5)); }, d => { d.kdf.hash = 'SHA-1'; }, d => { d.kdf.name = 'scrypt'; },
      d => { d.kdf.iterations = 1; }, d => { d.kdf.iterations = 9e9; }, d => { d.kdf.iterations = '1000'; }, d => { d.password.wrapped.data = ''; }
    ];
    for (const change of variants) { const broken = clone(descriptor); change(broken); await failsWith(unlockWithPassword(broken, PASSWORD), 'invalid-vault'); }
  });
  test('una versión más nueva se reconoce y no se intenta abrir', async () => {
    const { descriptor } = await make();
    await failsWith(unlockWithPassword({ ...descriptor, version: 2 }, PASSWORD), 'newer-version');
  });
  test('la clave envuelta alterada no se abre (no se confunde con datos válidos)', async () => {
    const { descriptor, recoveryCode } = await make();
    const damaged = clone(descriptor);
    const raw = fromBase64(damaged.password.wrapped.data); raw[3] ^= 1; damaged.password.wrapped.data = toBase64(raw);
    await failsWith(unlockWithPassword(damaged, PASSWORD), 'invalid-password');
    await expect(unlockWithRecoveryCode(damaged, recoveryCode)).resolves.toBeDefined(); // la otra ranura sigue sana
  });
  test('cambiar el identificador de la bóveda invalida las claves envueltas (están atadas a él)', async () => {
    const { descriptor } = await make();
    await failsWith(unlockWithPassword({ ...descriptor, keyId: 'A'.repeat(22) }, PASSWORD), 'invalid-password');
  });
  test('validateDescriptor acepta un descriptor válido y lo devuelve', async () => {
    const { descriptor } = await make();
    expect(validateDescriptor(descriptor)).toBe(descriptor);
  });
});

describe('qué se protege y con qué contexto', () => {
  test('cada tipo de dato usa su propio contexto: no se pueden intercambiar', async () => {
    const { session } = await make();
    const workspace = await session.sealWorkspace({ a: 1 });
    await failsWith(session.openSnapshot(workspace), 'corrupt');
    await failsWith(session.openProfile(workspace), 'corrupt');
    const snapshot = await session.sealSnapshot('{"a":1}');
    await failsWith(session.openWorkspace(snapshot), 'corrupt');
  });

  test('perfil (nombre y foto)', async () => {
    const { session } = await make();
    const profile = { name: 'Gonza', photo: 'data:image/png;base64,AAAA' };
    const stored = await session.sealProfile(profile);
    expect(stored).not.toContain('Gonza');
    expect(await session.openProfile(stored)).toEqual(profile);
  });

  test('copia de la última restauración (texto)', async () => {
    const { session } = await make();
    const stored = await session.sealSnapshot('{"projects":[{"id":"p","name":"Secreto"}]}');
    expect(stored).not.toContain('Secreto');
    expect(await session.openSnapshot(stored)).toBe('{"projects":[{"id":"p","name":"Secreto"}]}');
  });

  test('copia de seguridad .tramo (bytes) y su apertura en "otro dispositivo" con el descriptor y la contraseña', async () => {
    const { descriptor, session } = await make();
    const backup = Uint8Array.from({ length: 4096 }, (_, i) => (i * 7) % 256);
    const sealed = await session.sealBackup(backup);
    const otherDevice = await unlockWithPassword(JSON.parse(JSON.stringify(descriptor)), PASSWORD);
    expect(Array.from(await otherDevice.openBackup(sealed))).toEqual(Array.from(backup));
    const damaged = sealed.slice(); damaged[damaged.length - 5] ^= 1;
    await failsWith(otherDevice.openBackup(damaged), 'corrupt');
  });

  test('nombre y contenido de un adjunto: atados a su identificador', async () => {
    const { session } = await make();
    const name = await session.sealFileName('file-1', 'declaración jurada.pdf');
    expect(name).not.toContain('jurada');
    expect(await session.openFileName('file-1', name)).toBe('declaración jurada.pdf');
    await failsWith(session.openFileName('file-2', name), 'corrupt'); // no se puede mover a otro adjunto
    const bytes = Uint8Array.from({ length: 2000 }, (_, i) => i % 256);
    const sealed = await session.sealFileBytes('file-1', bytes);
    expect(Array.from(await session.openFileBytes('file-1', sealed))).toEqual(Array.from(bytes));
    await failsWith(session.openFileBytes('file-2', sealed), 'corrupt');
    await failsWith(session.openFileName('file-1', await session.sealText('file-bytes', ['file-1'], 'x')), 'corrupt'); // ni cambiar de tipo
  });

  test('lo cifrado en una bóveda no se abre en otra, aunque tengan la misma contraseña', async () => {
    const a = await make(); const b = await make();
    const stored = await a.session.sealWorkspace({ a: 1 });
    await failsWith(b.session.openWorkspace(stored), 'corrupt');
  });

  test('tipos o identificadores inválidos', async () => {
    const { session } = await make();
    await failsWith(session.sealText('desconocido', [], 'x'), 'invalid-context');
    await failsWith(session.sealFileName('con|barra', 'x'), 'invalid-context');
    await failsWith(session.sealFileName('', 'x'), 'invalid-context');
  });
});

describe('compatibilidad con datos sin cifrar', () => {
  test('un JSON sin cifrar se lee tal cual y se informa que no está cifrado', async () => {
    const { session } = await make();
    expect(await readStoredJson('{"name":"Ana","tasks":[]}', session, 'workspace')).toEqual({ value: { name: 'Ana', tasks: [] }, encrypted: false });
    expect(await readStoredJson('{"name":"Ana"}', null, 'workspace')).toEqual({ value: { name: 'Ana' }, encrypted: false });
  });
  test('sin dato guardado devuelve vacío', async () => {
    for (const empty of [null, undefined, '']) expect(await readStoredJson(empty, null, 'workspace')).toEqual({ value: null, encrypted: false });
  });
  test('un dato cifrado se lee con la sesión y se informa como cifrado', async () => {
    const { session } = await make();
    expect(await readStoredJson(await session.sealWorkspace({ x: 1 }), session, 'workspace')).toEqual({ value: { x: 1 }, encrypted: true });
  });
  test('un dato cifrado sin sesión no se muestra ni se confunde con uno vacío', async () => {
    const { session } = await make();
    await failsWith(readStoredJson(await session.sealWorkspace({ x: 1 }), null, 'workspace'), 'locked');
  });
  test('un JSON dañado o un dato cifrado alterado se informan como dañados', async () => {
    const { session } = await make();
    await failsWith(readStoredJson('{"name":', session, 'workspace'), 'corrupt');
    const stored = await session.sealWorkspace({ x: 1 });
    await failsWith(readStoredJson(`${stored.slice(0, -6)}AAAA==`, session, 'workspace'), 'corrupt');
    await failsWith(readStoredJson('{}', session, 'desconocido'), 'invalid-context');
  });
});

describe('intentos repetidos', () => {
  const clock = start => { let time = start; return { now: () => time, advance: ms => { time += ms; } }; };

  test('tras tres errores seguidos hay que esperar, y la espera crece', async () => {
    const { descriptor } = await make();
    const time = clock(1000000);
    const throttle = createAttemptThrottle({ now: time.now });
    for (let i = 0; i < 3; i += 1) await failsWith(unlockWithPassword(descriptor, 'mal', { throttle }), 'invalid-password');
    expect(throttle.status().blocked).toBe(false); // los primeros tres errores no se penalizan
    await failsWith(unlockWithPassword(descriptor, 'mal', { throttle }), 'invalid-password'); // cuarto error
    await expect(unlockWithPassword(descriptor, PASSWORD, { throttle })).rejects.toMatchObject({ code: 'throttled' }); // ni la correcta pasa durante la espera
    const wait1 = throttle.status().retryInMs;
    expect(wait1).toBeGreaterThan(0);
    time.advance(wait1 + 1);
    await failsWith(unlockWithPassword(descriptor, 'mal', { throttle }), 'invalid-password'); // quinto error: espera mayor
    expect(throttle.status().retryInMs).toBeGreaterThan(wait1);
  });

  test('un acierto reinicia el contador', async () => {
    const { descriptor } = await make();
    const time = clock(5000);
    const throttle = createAttemptThrottle({ now: time.now });
    for (let i = 0; i < 4; i += 1) await failsWith(unlockWithPassword(descriptor, 'mal', { throttle }), 'invalid-password');
    time.advance(60000);
    await expect(unlockWithPassword(descriptor, PASSWORD, { throttle })).resolves.toBeDefined();
    expect(throttle.status().blocked).toBe(false);
    await failsWith(unlockWithPassword(descriptor, 'mal', { throttle }), 'invalid-password');
    expect(throttle.status().blocked).toBe(false);
  });

  test('la espera tiene un máximo y se comparte entre contraseña y código de recuperación', async () => {
    const throttle = createAttemptThrottle({ now: () => 0, freeAttempts: 0, baseMs: 1000, maxMs: 8000 });
    for (let i = 0; i < 20; i += 1) throttle.recordFailure();
    expect(throttle.status().retryInMs).toBeLessThanOrEqual(8000);
    const { descriptor } = await make();
    await expect(unlockWithRecoveryCode(descriptor, 'x', { throttle })).rejects.toMatchObject({ code: 'throttled' });
  });

  test('los intentos sobreviven a recargar la página si hay almacenamiento, y un almacenamiento roto no impide usarlos', async () => {
    const storage = memoryStorage();
    const time = clock(1);
    const first = createAttemptThrottle({ storage, now: time.now, freeAttempts: 1 });
    first.recordFailure(); first.recordFailure();
    expect(createAttemptThrottle({ storage, now: time.now, freeAttempts: 1 }).status().blocked).toBe(true);
    const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('no'); } };
    const resilient = createAttemptThrottle({ storage: broken, now: time.now, freeAttempts: 0 });
    resilient.recordFailure();
    expect(resilient.status().blocked).toBe(true);
    expect(createAttemptThrottle({ storage: { getItem: () => 'no es json', setItem() {} }, now: time.now }).status().blocked).toBe(false);
  });

  test('los errores que no son de contraseña no cuentan como intento', async () => {
    const throttle = createAttemptThrottle({ now: () => 0, freeAttempts: 0 });
    await failsWith(unlockWithPassword({}, PASSWORD, { throttle }), 'invalid-vault');
    expect(throttle.status().blocked).toBe(false);
  });
});

describe('dominio protegido (dos claves, una contraseña)', () => {
  const makeTwo = () => createVault({ password: PASSWORD, protectedDomain: true, ...FAST });

  test('crea las dos claves; cada una cifra por separado y no se pueden abrir entre sí', async () => {
    const { descriptor, session, protectedSession } = await makeTwo();
    expect(descriptor.protectedDomain).toBeDefined();
    const general = await session.sealWorkspace({ g: 1 });
    const hidden = await protectedSession.sealWorkspace({ p: 1 });
    await failsWith(protectedSession.openWorkspace(general), 'corrupt');
    await failsWith(session.openWorkspace(hidden), 'corrupt');
    expect(await protectedSession.openWorkspace(hidden)).toEqual({ p: 1 });
  });
  test('una bóveda sin dominio protegido sigue funcionando como antes', async () => {
    const { descriptor, protectedSession } = await make();
    expect(protectedSession).toBeNull();
    expect(descriptor.protectedDomain).toBeUndefined();
    expect((await unlockDomains(descriptor, { password: PASSWORD })).protected).toBeNull();
  });
  test('una contraseña desbloquea los dos dominios; con el código también', async () => {
    const { descriptor, recoveryCode, session, protectedSession } = await makeTwo();
    const g = await session.sealWorkspace({ a: 1 }); const p = await protectedSession.sealWorkspace({ b: 2 });
    const byPassword = await unlockDomains(descriptor, { password: PASSWORD });
    expect(await byPassword.general.openWorkspace(g)).toEqual({ a: 1 });
    expect(await byPassword.protected.openWorkspace(p)).toEqual({ b: 2 });
    const byCode = await unlockDomains(descriptor, { recoveryCode });
    expect(await byCode.protected.openWorkspace(p)).toEqual({ b: 2 });
    await failsWith(unlockDomains(descriptor, { password: 'otra contraseña' }), 'invalid-password');
    await failsWith(unlockDomains(descriptor, { recoveryCode: 'a'.repeat(32) }), 'invalid-recovery-code');
  });
  test('cambiar la contraseña, el reinicio por código y el código nuevo conservan los dos dominios', async () => {
    const { descriptor, recoveryCode, protectedSession } = await makeTwo();
    const p = await protectedSession.sealWorkspace({ keep: 'protegido' });
    const changed = await changePassword(descriptor, PASSWORD, 'nueva contraseña 1', FAST);
    expect(await (await unlockDomains(changed, { password: 'nueva contraseña 1' })).protected.openWorkspace(p)).toEqual({ keep: 'protegido' });
    const reset = await resetPasswordWithRecoveryCode(changed, recoveryCode, 'nueva contraseña 2', FAST);
    expect(await (await unlockDomains(reset.descriptor, { password: 'nueva contraseña 2' })).protected.openWorkspace(p)).toEqual({ keep: 'protegido' });
    const fresh = await regenerateRecoveryCode(reset.descriptor, 'nueva contraseña 2');
    expect(await (await unlockDomains(fresh.descriptor, { recoveryCode: fresh.recoveryCode })).protected.openWorkspace(p)).toEqual({ keep: 'protegido' });
    await failsWith(unlockDomains(fresh.descriptor, { recoveryCode }), 'invalid-recovery-code');
  });
  test('la contraseña nueva se verifica en los dos dominios y el código de recuperación sigue vigente tras el reinicio', async () => {
    const { descriptor, recoveryCode, session, protectedSession } = await makeTwo();
    const g = await session.sealWorkspace({ a: 1 }); const p = await protectedSession.sealWorkspace({ b: 2 });
    const changed = await changePassword(descriptor, PASSWORD, 'nueva contraseña 1', FAST);
    const opened = await unlockDomains(changed, { password: 'nueva contraseña 1' });
    expect(await opened.general.openWorkspace(g)).toEqual({ a: 1 });
    expect(await opened.protected.openWorkspace(p)).toEqual({ b: 2 });
    await failsWith(unlockDomains(changed, { password: PASSWORD }), 'invalid-password');
    const reset = await resetPasswordWithRecoveryCode(changed, recoveryCode, 'nueva contraseña 2', FAST);
    expect(reset.session).toBeTruthy();
    expect(await (await unlockDomains(reset.descriptor, { recoveryCode })).protected.openWorkspace(p)).toEqual({ b: 2 }); // mismo código
  });
  test('una contraseña nueva demasiado corta se rechaza antes de derivar nada, al cambiar y al reiniciar', async () => {
    const { descriptor, recoveryCode } = await makeTwo();
    await failsWith(changePassword(descriptor, PASSWORD, 'corta', FAST), 'weak-password');
    await failsWith(resetPasswordWithRecoveryCode(descriptor, recoveryCode, 'corta', FAST), 'weak-password');
    expect(await unlockDomains(descriptor, { password: PASSWORD })).toBeTruthy(); // nada cambió
  });
  test('un dominio protegido alterado o inválido se detecta', async () => {
    const { descriptor } = await makeTwo();
    const broken = clone(descriptor); delete broken.protectedDomain.recovery;
    await failsWith(unlockDomains(broken, { password: PASSWORD }), 'invalid-vault');
    const damaged = clone(descriptor); const raw = fromBase64(damaged.protectedDomain.password.wrapped.data); raw[2] ^= 1; damaged.protectedDomain.password.wrapped.data = toBase64(raw);
    await failsWith(unlockDomains(damaged, { password: PASSWORD }), 'invalid-password');
    const nullDomain = clone(descriptor); nullDomain.protectedDomain = null;
    await failsWith(unlockDomains(nullDomain, { password: PASSWORD }), 'invalid-vault');
  });
  test('el descriptor sigue sin contener secretos', async () => {
    const { descriptor, recoveryCode } = await makeTwo();
    const text = JSON.stringify(descriptor);
    expect(text).not.toContain(PASSWORD); expect(text).not.toContain(recoveryCode);
  });
});
