/** @jest-environment node */
import {
  CryptoError, SEALED_PREFIX, contextFor, deriveKekFromPassword, deriveKekFromRecoveryCode, fromBase64, generateDataKey, generateRecoveryCode,
  isSealedString, isWebCryptoSupported, normalizeRecoveryCode, open, openFromString, randomBytes, seal, sealToString, toBase64, toBase64Url,
  unwrapDataKey, useCrypto, wrapDataKey
} from './webCrypto';

const { webcrypto } = require('crypto');
const { TextEncoder: NodeEncoder } = require('util');
beforeAll(() => { useCrypto(webcrypto); if (typeof globalThis.TextEncoder === 'undefined') globalThis.TextEncoder = NodeEncoder; });
afterAll(() => useCrypto(null));

const bytes = (...values) => new Uint8Array(values);
const failsWith = async (promise, code) => { await expect(promise).rejects.toBeInstanceOf(CryptoError); await expect(promise).rejects.toMatchObject({ code }); };
const newKey = () => generateDataKey();

describe('base64', () => {
  test('ida y vuelta con todos los valores de byte y todos los largos de relleno', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    for (const length of [0, 1, 2, 3, 4, 5, 255, 256]) {
      const sample = all.slice(0, length);
      expect(Array.from(fromBase64(toBase64(sample)))).toEqual(Array.from(sample));
    }
    expect(toBase64(Buffer.from('Tramo web'))).toBe(Buffer.from('Tramo web').toString('base64'));
  });
  test('rechaza texto que no es base64', () => {
    for (const bad of ['abc', 'ab=c', '!!!!', 'AAA=A', null, 5]) expect(() => fromBase64(bad)).toThrow(CryptoError);
  });
  test('la variante para URL no usa +, / ni =', () => {
    expect(toBase64Url(bytes(251, 255, 254))).toBe('-__-');
  });
});

describe('soporte', () => {
  test('detecta cuando WebCrypto no está disponible y avisa en lugar de guardar sin cifrar', async () => {
    useCrypto({});
    expect(isWebCryptoSupported()).toBe(false);
    await failsWith(generateDataKey(), 'unsupported');
    expect(() => randomBytes(4)).toThrow(/conexión segura/);
    useCrypto(webcrypto);
    expect(isWebCryptoSupported()).toBe(true);
  });
});

describe('cifrar y descifrar', () => {
  test('ida y vuelta de bytes', async () => {
    const key = await newKey();
    const plain = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
    expect(Array.from(await open(key, await seal(key, plain, 'ctx'), 'ctx'))).toEqual(Array.from(plain));
  });
  test('un dato vacío también se cifra y se recupera', async () => {
    const key = await newKey();
    expect((await open(key, await seal(key, new Uint8Array(0), 'ctx'), 'ctx')).length).toBe(0);
  });
  test('dos cifrados del mismo dato son distintos (IV nuevo)', async () => {
    const key = await newKey();
    const a = await seal(key, bytes(1, 2, 3), 'ctx');
    const b = await seal(key, bytes(1, 2, 3), 'ctx');
    expect(toBase64(a)).not.toBe(toBase64(b));
  });
  test('el dato cifrado no contiene el texto original', async () => {
    const key = await newKey();
    const sealed = await seal(key, Buffer.from('mi tarea secreta'), 'ctx');
    expect(Buffer.from(sealed).toString('latin1')).not.toContain('secreta');
  });
  test('una clave equivocada falla', async () => {
    const sealed = await seal(await newKey(), bytes(1, 2, 3), 'ctx');
    await failsWith(open(await newKey(), sealed, 'ctx'), 'corrupt');
  });
  test('un contexto distinto falla aunque la clave sea la correcta', async () => {
    const key = await newKey();
    await failsWith(open(key, await seal(key, bytes(9), 'workspace'), 'snapshot'), 'corrupt');
  });
  test('cualquier byte alterado se detecta', async () => {
    const key = await newKey();
    const sealed = await seal(key, Buffer.from('datos importantes'), 'ctx');
    for (const index of [4, 10, 16, sealed.length - 1]) { // IV, texto cifrado y etiqueta
      const damaged = sealed.slice(); damaged[index] ^= 1;
      await failsWith(open(key, damaged, 'ctx'), 'corrupt');
    }
  });
  test('formato desconocido o truncado', async () => {
    const key = await newKey();
    const sealed = await seal(key, bytes(1), 'ctx');
    await failsWith(open(key, sealed.slice(0, 20), 'ctx'), 'invalid-format');
    const wrongMagic = sealed.slice(); wrongMagic[0] = 0;
    await failsWith(open(key, wrongMagic, 'ctx'), 'invalid-format');
    await failsWith(open(key, new Uint8Array(0), 'ctx'), 'invalid-format');
  });
  test('sin clave (bóveda bloqueada) no se cifra ni se descifra', async () => {
    await failsWith(seal(null, bytes(1), 'ctx'), 'locked');
    await failsWith(open(undefined, bytes(1), 'ctx'), 'locked');
  });
  test('un archivo grande (5 MB) se cifra y se recupera íntegro', async () => {
    const key = await newKey();
    const big = new Uint8Array(5 * 1024 * 1024).map((_, i) => (i * 31) % 251);
    const back = await open(key, await seal(key, big, 'file'), 'file');
    expect(Buffer.compare(Buffer.from(back), Buffer.from(big))).toBe(0);
  });
});

describe('texto guardado', () => {
  test('lleva un prefijo que lo distingue de un JSON sin cifrar', async () => {
    const key = await newKey();
    const text = await sealToString(key, Buffer.from('{"a":1}'), 'ctx');
    expect(text.startsWith(SEALED_PREFIX)).toBe(true);
    expect(isSealedString(text)).toBe(true);
    expect(isSealedString('{"a":1}')).toBe(false);
    expect(isSealedString(null)).toBe(false);
    expect(Buffer.from(await openFromString(key, text, 'ctx')).toString()).toBe('{"a":1}');
  });
  test('texto sin el prefijo o con base64 roto se rechaza', async () => {
    const key = await newKey();
    await failsWith(Promise.resolve().then(() => openFromString(key, '{"a":1}', 'ctx')), 'invalid-format');
    await expect(Promise.resolve().then(() => openFromString(key, `${SEALED_PREFIX}@@@@`, 'ctx'))).rejects.toMatchObject({ code: 'invalid-format' });
  });
});

describe('contextos', () => {
  test('arma contextos válidos y rechaza los inválidos', () => {
    expect(contextFor('workspace', 'abc')).toBe('tramo-web|workspace|abc');
    expect(() => contextFor('otro', 'abc')).toThrow(CryptoError);
    expect(() => contextFor('file-name', '')).toThrow(CryptoError);
    expect(() => contextFor('file-name', 'a|b')).toThrow(CryptoError);
  });
});

describe('claves', () => {
  test('una clave envuelta solo se abre con la clave y el contexto correctos', async () => {
    const dek = await generateDataKey();
    const salt = randomBytes(16);
    const kek = await deriveKekFromPassword('contraseña', salt, 1000);
    const wrapped = await wrapDataKey(dek, kek, 'ctx');
    const opened = await unwrapDataKey(wrapped, kek, 'ctx');
    expect(opened.extractable).toBe(false);
    await failsWith(unwrapDataKey(wrapped, await deriveKekFromPassword('otra cosa', salt, 1000), 'ctx'), 'unwrap-failed');
    await failsWith(unwrapDataKey(wrapped, kek, 'otro-ctx'), 'unwrap-failed');
    await failsWith(unwrapDataKey({ ...wrapped, data: toBase64(bytes(...new Array(40).fill(1))) }, kek, 'ctx'), 'unwrap-failed');
  });
  test('la clave abierta es no extraíble: no se pueden leer sus bytes', async () => {
    const dek = await generateDataKey();
    const kek = await deriveKekFromPassword('contraseña', randomBytes(16), 1000);
    const opened = await unwrapDataKey(await wrapDataKey(dek, kek, 'ctx'), kek, 'ctx');
    await expect(webcrypto.subtle.exportKey('raw', opened)).rejects.toBeDefined();
  });
  test('la misma contraseña y sal dan la misma clave; otra sal, otra clave', async () => {
    const dek = await generateDataKey();
    const salt = randomBytes(16);
    const wrapped = await wrapDataKey(dek, await deriveKekFromPassword('igual', salt, 1000), 'c');
    await expect(unwrapDataKey(wrapped, await deriveKekFromPassword('igual', salt, 1000), 'c')).resolves.toBeDefined();
    await failsWith(unwrapDataKey(wrapped, await deriveKekFromPassword('igual', randomBytes(16), 1000), 'c'), 'unwrap-failed');
  });
  test('la contraseña se normaliza (é compuesta y descompuesta son la misma)', async () => {
    const dek = await generateDataKey();
    const salt = randomBytes(16);
    const wrapped = await wrapDataKey(dek, await deriveKekFromPassword('caf\u00e9-secreto', salt, 1000), 'c');
    await expect(unwrapDataKey(wrapped, await deriveKekFromPassword('cafe\u0301-secreto', salt, 1000), 'c')).resolves.toBeDefined();
  });
  test('el código de recuperación tiene 32 caracteres, es distinto cada vez y tolera formatos al pegarlo', () => {
    const a = generateRecoveryCode(); const b = generateRecoveryCode();
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(a).not.toBe(b);
    expect(normalizeRecoveryCode(` ${a.slice(0, 8)}\n${a.slice(8)}\u200b `)).toBe(a);
    expect(normalizeRecoveryCode('ab\u2013cd')).toBe('ab-cd');
    expect(normalizeRecoveryCode('AbC')).toBe('AbC'); // no cambia mayúsculas
  });
  test('la clave derivada del código solo abre con ese código', async () => {
    const dek = await generateDataKey();
    const salt = randomBytes(16);
    const code = generateRecoveryCode();
    const wrapped = await wrapDataKey(dek, await deriveKekFromRecoveryCode(code, salt), 'r');
    await expect(unwrapDataKey(wrapped, await deriveKekFromRecoveryCode(code, salt), 'r')).resolves.toBeDefined();
    await failsWith(unwrapDataKey(wrapped, await deriveKekFromRecoveryCode(generateRecoveryCode(), salt), 'r'), 'unwrap-failed');
  });
});
