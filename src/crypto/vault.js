// Bóveda de Tramo web y móvil: una clave de datos aleatoria (DEK) protegida de dos maneras, con la contraseña
// y con un código de recuperación. Nada de lo que se guarda en el dispositivo permite descifrar sin una de las dos.
//
// El "descriptor" (lo único que se guarda) contiene las sales, los parámetros y la DEK envuelta. No contiene la
// contraseña, el código de recuperación ni la clave en claro, y es portable: en el futuro podrá viajar a otro
// dispositivo para abrir la misma bóveda con la misma contraseña.
//
// La sesión desbloqueada mantiene la DEK solo en memoria y como clave no extraíble: ningún script puede leer sus bytes,
// aunque sí puede pedirle a la sesión que cifre o descifre mientras esté desbloqueada.
import {
  CONTEXT_KINDS, CryptoError, IV_BYTES, SALT_BYTES, bytesToText, contextFor, deriveKekFromPassword, deriveKekFromRecoveryCode, fromBase64,
  generateDataKey, generateRecoveryCode, isSealedString, normalizeRecoveryCode, open, openFromString, randomBytes, seal, sealToString,
  textToBytes, toBase64, toBase64Url, unwrapDataKey, wrapDataKey
} from './webCrypto';

export const VAULT_FORMAT = 'tramo-web-vault';
export const VAULT_VERSION = 1;
export const DEFAULT_ITERATIONS = 600000; // PBKDF2-HMAC-SHA-256; WebCrypto no ofrece scrypt ni Argon2.
export const MIN_ITERATIONS = 1000;
export const MAX_ITERATIONS = 5000000;
export const DEFAULT_MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 1024;

const wrapContext = (keyId, slot) => `tramo-web|vault-wrap|${keyId}|${slot}`;

function checkPassword(password, minLength) {
  if (typeof password !== 'string' || password.length < minLength || password.length > MAX_PASSWORD_LENGTH) {
    throw new CryptoError('weak-password', `Usá una contraseña de al menos ${minLength} caracteres.`);
  }
}
function checkIterations(iterations) {
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
    throw new CryptoError('invalid-vault', 'La configuración de la bóveda no es válida.');
  }
}

// --- intentos repetidos ---
// Espera creciente tras varios errores seguidos. Es solo del lado del cliente: frena el tecleo al azar y los
// errores de tipeo, pero quien tenga acceso al almacenamiento puede saltearlo. La defensa real es la derivación lenta.
export function createAttemptThrottle({ storage = null, key = 'tramo-web-vault-attempts', now = () => Date.now(), freeAttempts = 3, baseMs = 1000, maxMs = 15 * 60 * 1000 } = {}) {
  let memory = { failures: 0, lastFailureAt: 0 };
  const read = () => {
    try {
      const parsed = storage && JSON.parse(storage.getItem(key) || 'null');
      if (parsed && Number.isFinite(parsed.failures) && Number.isFinite(parsed.lastFailureAt)) memory = { failures: parsed.failures, lastFailureAt: parsed.lastFailureAt };
    } catch { /* se usa la memoria */ }
    return memory;
  };
  const write = value => { memory = value; try { if (storage) storage.setItem(key, JSON.stringify(value)); } catch { /* se usa la memoria */ } };
  const delayFor = failures => (failures <= freeAttempts ? 0 : Math.min(maxMs, baseMs * 2 ** (failures - freeAttempts - 1)));
  return {
    status() {
      const { failures, lastFailureAt } = read();
      const remaining = delayFor(failures) - (now() - lastFailureAt);
      return remaining > 0 ? { blocked: true, retryInMs: remaining } : { blocked: false, retryInMs: 0 };
    },
    recordFailure() { write({ failures: read().failures + 1, lastFailureAt: now() }); },
    recordSuccess() { write({ failures: 0, lastFailureAt: 0 }); }
  };
}

// --- descriptor ---
export function validateDescriptor(descriptor) {
  const invalid = () => new CryptoError('invalid-vault', 'La configuración de la bóveda está dañada o no es válida.');
  if (!descriptor || typeof descriptor !== 'object' || descriptor.format !== VAULT_FORMAT) throw invalid();
  if (Number.isInteger(descriptor.version) && descriptor.version > VAULT_VERSION) {
    throw new CryptoError('newer-version', 'La bóveda se creó con una versión más nueva de Tramo. Actualizá la aplicación para abrirla.');
  }
  const isB64 = (value, bytes) => { try { return fromBase64(value).length === bytes; } catch { return false; } };
  const wrapped = slot => slot && isB64(slot.salt, SALT_BYTES) && slot.wrapped && isB64(slot.wrapped.iv, IV_BYTES) && typeof slot.wrapped.data === 'string' && slot.wrapped.data !== '';
  if (descriptor.version !== VAULT_VERSION || typeof descriptor.keyId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(descriptor.keyId)
    || !descriptor.kdf || descriptor.kdf.name !== 'PBKDF2' || descriptor.kdf.hash !== 'SHA-256'
    || !wrapped(descriptor.password) || !wrapped(descriptor.recovery)) throw invalid();
  checkIterations(descriptor.kdf.iterations);
  if (descriptor.protectedDomain !== undefined) {
    const second = descriptor.protectedDomain;
    const slot = value => value && value.wrapped && isB64(value.wrapped.iv, IV_BYTES) && typeof value.wrapped.data === 'string' && value.wrapped.data !== '';
    if (!second || !slot(second.password) || !slot(second.recovery)) throw invalid();
  }
  return descriptor;
}

// --- sesión desbloqueada ---
function createSession(keyId, dataKey) {
  let key = dataKey;
  const current = () => { if (!key) throw new CryptoError('locked', 'La bóveda está bloqueada.'); return key; };
  const ctx = (kind, ids) => contextFor(kind, keyId, ...ids);
  const session = {
    keyId,
    isLocked: () => key === null,
    lock() { key = null; },
    // Todas las funciones son asíncronas: los errores (bóveda bloqueada, contexto inválido) llegan siempre como promesa rechazada.
    async sealBytes(kind, ids, bytes) { return seal(current(), bytes, ctx(kind, ids)); },
    async openBytes(kind, ids, sealed) { return open(current(), sealed, ctx(kind, ids)); },
    async sealText(kind, ids, text) { return sealToString(current(), textToBytes(text), ctx(kind, ids)); },
    async openText(kind, ids, stored) { return bytesToText(await openFromString(current(), stored, ctx(kind, ids))); },
    async sealJson(kind, ids, value) { return session.sealText(kind, ids, JSON.stringify(value)); },
    async openJson(kind, ids, stored) {
      const text = await session.openText(kind, ids, stored);
      try { return JSON.parse(text); } catch { throw new CryptoError('corrupt', 'Los datos descifrados están dañados.'); }
    }
  };
  // Una función por cada cosa que se protege. Cada una usa su propio contexto.
  Object.assign(session, {
    sealWorkspace: value => session.sealJson('workspace', [], value),
    openWorkspace: stored => session.openJson('workspace', [], stored),
    sealProfile: value => session.sealJson('profile', [], value),
    openProfile: stored => session.openJson('profile', [], stored),
    sealSnapshot: text => session.sealText('snapshot', [], text),
    openSnapshot: stored => session.openText('snapshot', [], stored),
    sealBackup: bytes => session.sealBytes('backup', [], bytes),
    openBackup: sealed => session.openBytes('backup', [], sealed),
    sealFileName: (fileId, name) => session.sealText('file-name', [fileId], name),
    openFileName: (fileId, stored) => session.openText('file-name', [fileId], stored),
    sealFileBytes: (fileId, bytes) => session.sealBytes('file-bytes', [fileId], bytes),
    openFileBytes: (fileId, sealed) => session.openBytes('file-bytes', [fileId], sealed)
  });
  return session;
}

const throttled = throttle => {
  const status = throttle?.status();
  if (status?.blocked) {
    const seconds = Math.ceil(status.retryInMs / 1000);
    throw new CryptoError('throttled', `Demasiados intentos. Probá de nuevo en ${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}.`, { retryInMs: status.retryInMs });
  }
};

// --- operaciones ---
// La bóveda puede llevar un segundo dominio ("protegido") con su propia clave de datos. Las dos claves se crean juntas y
// se protegen con la misma contraseña y el mismo código de recuperación; el código solo existe al crear la bóveda,
// por eso el dominio protegido no puede agregarse después.
const slotContext = (keyId, kind, domain) => wrapContext(keyId, domain === 'protected' ? `${kind}-protected` : kind);
const wrappedFor = (descriptor, kind, domain) => (domain === 'protected' ? descriptor.protectedDomain?.[kind]?.wrapped : descriptor[kind].wrapped);

export async function createVault({ password, iterations = DEFAULT_ITERATIONS, minPasswordLength = DEFAULT_MIN_PASSWORD_LENGTH, protectedDomain = false, now = () => new Date() } = {}) {
  checkPassword(password, minPasswordLength);
  checkIterations(iterations);
  const keyId = toBase64Url(randomBytes(16));
  const passwordSalt = randomBytes(SALT_BYTES);
  const recoverySalt = randomBytes(SALT_BYTES);
  const recoveryCode = generateRecoveryCode();
  const [passwordKek, recoveryKek] = await Promise.all([deriveKekFromPassword(password, passwordSalt, iterations), deriveKekFromRecoveryCode(recoveryCode, recoverySalt)]);
  const generated = await generateDataKey();
  const descriptor = {
    format: VAULT_FORMAT, version: VAULT_VERSION, keyId, createdAt: now().toISOString(),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations },
    password: { salt: toBase64(passwordSalt), wrapped: await wrapDataKey(generated, passwordKek, slotContext(keyId, 'password', 'general')) },
    recovery: { salt: toBase64(recoverySalt), wrapped: await wrapDataKey(generated, recoveryKek, slotContext(keyId, 'recovery', 'general')) }
  };
  let protectedSession = null;
  if (protectedDomain) {
    const second = await generateDataKey();
    descriptor.protectedDomain = {
      password: { wrapped: await wrapDataKey(second, passwordKek, slotContext(keyId, 'password', 'protected')) },
      recovery: { wrapped: await wrapDataKey(second, recoveryKek, slotContext(keyId, 'recovery', 'protected')) }
    };
    protectedSession = createSession(keyId, await unwrapDataKey(descriptor.protectedDomain.password.wrapped, passwordKek, slotContext(keyId, 'password', 'protected')));
  }
  // Las copias extraíbles se descartan: las sesiones trabajan con versiones no extraíbles de las mismas claves.
  const dataKey = await unwrapDataKey(descriptor.password.wrapped, passwordKek, slotContext(keyId, 'password', 'general'));
  return { descriptor, recoveryCode, session: createSession(keyId, dataKey), protectedSession };
}

// Abre las claves de los dos dominios con la contraseña o con el código de recuperación.
async function openDomains(descriptor, kind, secret, extractable) {
  validateDescriptor(descriptor);
  if (kind === 'password' && (typeof secret !== 'string' || secret.length > MAX_PASSWORD_LENGTH)) throw new CryptoError('invalid-password', 'La contraseña es incorrecta.');
  const kek = kind === 'password'
    ? await deriveKekFromPassword(secret, fromBase64(descriptor.password.salt), descriptor.kdf.iterations)
    : await deriveKekFromRecoveryCode(normalizeRecoveryCode(secret), fromBase64(descriptor.recovery.salt));
  const keys = {};
  for (const domain of ['general', 'protected']) {
    const wrapped = wrappedFor(descriptor, kind, domain);
    if (!wrapped) { keys[domain] = null; continue; }
    try { keys[domain] = await unwrapDataKey(wrapped, kek, slotContext(descriptor.keyId, kind, domain), { extractable }); }
    catch {
      throw kind === 'password'
        ? new CryptoError('invalid-password', 'La contraseña es incorrecta o la configuración de la bóveda fue alterada.')
        : new CryptoError('invalid-recovery-code', 'El código de recuperación es incorrecto o la configuración de la bóveda fue alterada.');
    }
  }
  return keys;
}
const openWithPassword = async (descriptor, password, extractable) => (await openDomains(descriptor, 'password', password, extractable)).general;
const openWithRecoveryCode = async (descriptor, code, extractable) => (await openDomains(descriptor, 'recovery', code, extractable)).general;

async function guarded(throttle, action) {
  throttled(throttle);
  try { const result = await action(); throttle?.recordSuccess(); return result; }
  catch (error) { if (error.code === 'invalid-password' || error.code === 'invalid-recovery-code') throttle?.recordFailure(); throw error; }
}

export const unlockWithPassword = (descriptor, password, { throttle } = {}) =>
  guarded(throttle, async () => { validateDescriptor(descriptor); return createSession(descriptor.keyId, await openWithPassword(descriptor, password, false)); });

export const unlockWithRecoveryCode = (descriptor, code, { throttle } = {}) =>
  guarded(throttle, async () => { validateDescriptor(descriptor); return createSession(descriptor.keyId, await openWithRecoveryCode(descriptor, code, false)); });

// Desbloquea los dos dominios de una vez. `protected` es null si la bóveda no tiene dominio protegido.
export const unlockDomains = (descriptor, { password, recoveryCode } = {}, { throttle } = {}) =>
  guarded(throttle, async () => {
    validateDescriptor(descriptor);
    const keys = await openDomains(descriptor, password !== undefined ? 'password' : 'recovery', password !== undefined ? password : recoveryCode, false);
    return { general: createSession(descriptor.keyId, keys.general), protected: keys.protected ? createSession(descriptor.keyId, keys.protected) : null };
  });

async function rewrap(descriptor, keys, { password, iterations, minPasswordLength = DEFAULT_MIN_PASSWORD_LENGTH }) {
  checkPassword(password, minPasswordLength);
  const rounds = iterations ?? descriptor.kdf.iterations;
  checkIterations(rounds);
  const salt = randomBytes(SALT_BYTES);
  const kek = await deriveKekFromPassword(password, salt, rounds);
  const next = { ...descriptor, kdf: { ...descriptor.kdf, iterations: rounds }, password: { salt: toBase64(salt), wrapped: await wrapDataKey(keys.general, kek, slotContext(descriptor.keyId, 'password', 'general')) } };
  if (keys.protected) next.protectedDomain = { ...descriptor.protectedDomain, password: { wrapped: await wrapDataKey(keys.protected, kek, slotContext(descriptor.keyId, 'password', 'protected')) } };
  return next;
}

// Comprueba que el descriptor nuevo realmente se abre con la contraseña nueva, en los dos dominios. Se hace ANTES de
// guardarlo: si falla, no se escribe nada y sigue valiendo la contraseña anterior. Devuelve las claves abiertas.
async function verifyRewrapped(next, password) {
  try { return await openDomains(next, 'password', password, false); }
  catch { throw new CryptoError('verify-failed', 'No se pudo verificar la contraseña nueva. Se conserva la anterior y tus datos no cambiaron.'); }
}

// Cambiar la contraseña solo vuelve a envolver las claves de datos: los datos cifrados no se tocan.
export async function changePassword(descriptor, currentPassword, newPassword, { throttle, ...options } = {}) {
  checkPassword(newPassword, options.minPasswordLength ?? DEFAULT_MIN_PASSWORD_LENGTH);
  return guarded(throttle, async () => {
    const keys = await openDomains(descriptor, 'password', currentPassword, true); // extraíbles solo dentro de esta función
    const next = await rewrap(descriptor, keys, { ...options, password: newPassword });
    await verifyRewrapped(next, newPassword);
    return next;
  });
}

// "Olvidé mi contraseña": el código de recuperación abre la bóveda y permite fijar una contraseña nueva.
export async function resetPasswordWithRecoveryCode(descriptor, code, newPassword, { throttle, ...options } = {}) {
  checkPassword(newPassword, options.minPasswordLength ?? DEFAULT_MIN_PASSWORD_LENGTH);
  return guarded(throttle, async () => {
    const keys = await openDomains(descriptor, 'recovery', code, true);
    const next = await rewrap(descriptor, keys, { ...options, password: newPassword }); // el código de recuperación sigue vigente
    const opened = await verifyRewrapped(next, newPassword);
    return { descriptor: next, session: createSession(next.keyId, opened.general) };
  });
}

// Genera un código nuevo; el anterior deja de servir.
export async function regenerateRecoveryCode(descriptor, password, { throttle } = {}) {
  return guarded(throttle, async () => {
    const keys = await openDomains(descriptor, 'password', password, true);
    const salt = randomBytes(SALT_BYTES);
    const recoveryCode = generateRecoveryCode();
    const kek = await deriveKekFromRecoveryCode(recoveryCode, salt);
    const next = { ...descriptor, recovery: { salt: toBase64(salt), wrapped: await wrapDataKey(keys.general, kek, slotContext(descriptor.keyId, 'recovery', 'general')) } };
    if (keys.protected) next.protectedDomain = { ...descriptor.protectedDomain, recovery: { wrapped: await wrapDataKey(keys.protected, kek, slotContext(descriptor.keyId, 'recovery', 'protected')) } };
    return { descriptor: next, recoveryCode };
  });
}

// Compatibilidad con datos sin cifrar: si lo guardado es un JSON común se lee tal cual; si está cifrado, hace falta la sesión.
export async function readStoredJson(stored, session, kind, ids = []) {
  if (!CONTEXT_KINDS.includes(kind)) throw new CryptoError('invalid-context', `Tipo de dato cifrado desconocido: ${kind}.`);
  if (stored === null || stored === undefined || stored === '') return { value: null, encrypted: false };
  if (isSealedString(stored)) {
    if (!session) throw new CryptoError('locked', 'Estos datos están cifrados: desbloqueá la bóveda para leerlos.');
    return { value: await session.openJson(kind, ids, stored), encrypted: true };
  }
  try { return { value: JSON.parse(stored), encrypted: false }; }
  catch { throw new CryptoError('corrupt', 'Los datos guardados están dañados.'); }
}
