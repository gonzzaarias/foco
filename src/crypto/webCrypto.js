/* global globalThis */
// Primitivas de cifrado de Tramo web y móvil sobre la API WebCrypto del navegador.
// Este archivo no guarda nada ni conoce la interfaz: solo cifra, descifra y envuelve claves.
//
// Formato de un dato cifrado (bytes): "TWC1" · IV (12 bytes) · texto cifrado con etiqueta de autenticación (AES-256-GCM).
// En almacenamientos de texto (localStorage) se escribe como "tw1." + base64, y así se distingue de un JSON sin cifrar.
//
// Cada dato se cifra con un "contexto" que se autentica junto con él (AAD). Un dato cifrado para un propósito
// (por ejemplo, el espacio de trabajo) no se puede abrir como otro (una copia, el nombre de un adjunto) ni
// como el mismo propósito de otro dispositivo o de otra bóveda, aunque se tenga la clave.

let override = null;
// Permite usar otra implementación de WebCrypto (pruebas, o un entorno que no la expone como global).
export const useCrypto = implementation => { override = implementation || null; };
const platform = () => override || globalThis.crypto;

export class CryptoError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'CryptoError';
    this.code = code;
    Object.assign(this, extra);
  }
}

export const IV_BYTES = 12;
export const SALT_BYTES = 16;
const TAG_BYTES = 16;
const MAGIC = [0x54, 0x57, 0x43, 0x31]; // "TWC1"
export const SEALED_PREFIX = 'tw1.';

export function isWebCryptoSupported() {
  const c = platform();
  return Boolean(c && c.subtle && typeof c.getRandomValues === 'function'
    && ['encrypt', 'decrypt', 'deriveKey', 'wrapKey', 'unwrapKey', 'importKey', 'generateKey'].every(name => typeof c.subtle[name] === 'function'));
}

function subtle() {
  if (!isWebCryptoSupported()) {
    throw new CryptoError('unsupported', 'Este navegador no permite cifrar los datos. Hace falta una conexión segura (HTTPS) y un navegador reciente.');
  }
  return platform().subtle;
}

const encoder = () => new TextEncoder();
const decoder = () => new TextDecoder('utf-8', { fatal: true });
export const textToBytes = text => encoder().encode(String(text));
export const bytesToText = bytes => decoder().decode(bytes);

export function randomBytes(length) {
  subtle(); // verifica que haya soporte
  return platform().getRandomValues(new Uint8Array(length));
}

// --- base64 (sin btoa/atob, para que funcione igual en cualquier entorno) ---
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = new Map([...ALPHABET].map((char, index) => [char, index]));

export function toBase64(bytes) {
  const input = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < input.length; i += 3) {
    const a = input[i]; const b = input[i + 1]; const c = input[i + 2];
    out += ALPHABET[a >> 2] + ALPHABET[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += i + 1 < input.length ? ALPHABET[((b & 15) << 2) | ((c ?? 0) >> 6)] : '=';
    out += i + 2 < input.length ? ALPHABET[c & 63] : '=';
  }
  return out;
}

export function fromBase64(text) {
  if (typeof text !== 'string' || text.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(text)) {
    throw new CryptoError('invalid-format', 'Los datos cifrados no tienen un formato válido.');
  }
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((text.length / 4) * 3 - padding);
  let position = 0;
  for (let i = 0; i < text.length; i += 4) {
    const values = [0, 1, 2, 3].map(offset => (text[i + offset] === '=' ? 0 : LOOKUP.get(text[i + offset])));
    const word = (values[0] << 18) | (values[1] << 12) | (values[2] << 6) | values[3];
    if (position < out.length) out[position++] = (word >> 16) & 255;
    if (position < out.length) out[position++] = (word >> 8) & 255;
    if (position < out.length) out[position++] = word & 255;
  }
  return out;
}

export const toBase64Url = bytes => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// --- contextos ---
export const CONTEXT_KINDS = ['workspace', 'profile', 'backup', 'snapshot', 'file-bytes', 'file-name'];

export function contextFor(kind, ...parts) {
  if (!CONTEXT_KINDS.includes(kind)) throw new CryptoError('invalid-context', `Tipo de dato cifrado desconocido: ${kind}.`);
  if (parts.some(part => typeof part !== 'string' || part === '' || part.includes('|'))) {
    throw new CryptoError('invalid-context', 'El contexto del dato cifrado no es válido.');
  }
  return ['tramo-web', kind, ...parts].join('|');
}

// --- cifrar y descifrar ---
const asBytes = value => (ArrayBuffer.isView(value) ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength) : new Uint8Array(value));

function assertKey(key) {
  if (!key || key.type !== 'secret') throw new CryptoError('locked', 'La bóveda está bloqueada.');
}

export async function seal(key, plain, context) {
  assertKey(key);
  const api = subtle();
  const iv = randomBytes(IV_BYTES);
  const cipher = new Uint8Array(await api.encrypt({ name: 'AES-GCM', iv, additionalData: textToBytes(context), tagLength: 128 }, key, asBytes(plain)));
  const out = new Uint8Array(MAGIC.length + IV_BYTES + cipher.length);
  out.set(MAGIC, 0); out.set(iv, MAGIC.length); out.set(cipher, MAGIC.length + IV_BYTES);
  return out;
}

export async function open(key, sealed, context) {
  assertKey(key);
  const api = subtle();
  const bytes = asBytes(sealed);
  const header = MAGIC.length + IV_BYTES;
  if (bytes.length < header + TAG_BYTES || MAGIC.some((value, index) => bytes[index] !== value)) {
    throw new CryptoError('invalid-format', 'Los datos no tienen un formato cifrado reconocido.');
  }
  try {
    return new Uint8Array(await api.decrypt({ name: 'AES-GCM', iv: bytes.slice(MAGIC.length, header), additionalData: textToBytes(context), tagLength: 128 }, key, bytes.slice(header)));
  } catch {
    // La clave equivocada, un cambio de contexto y un dato alterado fallan igual: no se distinguen a propósito.
    throw new CryptoError('corrupt', 'No se pudieron autenticar los datos: la clave es incorrecta o fueron alterados.');
  }
}

export const isSealedString = value => typeof value === 'string' && value.startsWith(SEALED_PREFIX);
export const sealToString = async (key, plain, context) => SEALED_PREFIX + toBase64(await seal(key, plain, context));
export function openFromString(key, stored, context) {
  if (!isSealedString(stored)) throw new CryptoError('invalid-format', 'Los datos no tienen un formato cifrado reconocido.');
  return open(key, fromBase64(stored.slice(SEALED_PREFIX.length)), context);
}

// --- claves ---
export async function generateDataKey() {
  // Extraíble solo para poder envolverla; después se vuelve a abrir como no extraíble y esta copia se descarta.
  return subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export async function deriveKekFromPassword(password, salt, iterations) {
  const api = subtle();
  const base = await api.importKey('raw', textToBytes(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return api.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

// El código de recuperación ya es aleatorio y largo: no necesita estirarse con muchas iteraciones.
export async function deriveKekFromRecoveryCode(code, salt) {
  const api = subtle();
  const base = await api.importKey('raw', textToBytes(code), 'HKDF', false, ['deriveKey']);
  return api.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: textToBytes('Tramo web vault · recovery v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}

export const generateRecoveryCode = () => toBase64Url(randomBytes(24));

// Se toleran espacios, saltos de línea, caracteres invisibles y guiones tipográficos al pegar el código.
// No se cambian mayúsculas por minúsculas: el alfabeto las distingue y cambiarlas bajaría la entropía.
export const normalizeRecoveryCode = code => String(code).normalize('NFKC').replace(/[\s\u200B-\u200D\u2060\uFEFF]+/g, '').replace(/[\u2010-\u2015\u2212]/g, '-');

export async function wrapDataKey(dataKey, kek, context) {
  const iv = randomBytes(IV_BYTES);
  const wrapped = await subtle().wrapKey('raw', dataKey, kek, { name: 'AES-GCM', iv, additionalData: textToBytes(context), tagLength: 128 });
  return { iv: toBase64(iv), data: toBase64(wrapped) };
}

export async function unwrapDataKey(wrapped, kek, context, { extractable = false } = {}) {
  const api = subtle();
  try {
    return await api.unwrapKey('raw', fromBase64(wrapped.data), kek, { name: 'AES-GCM', iv: fromBase64(wrapped.iv), additionalData: textToBytes(context), tagLength: 128 },
      { name: 'AES-GCM' }, extractable, ['encrypt', 'decrypt']);
  } catch {
    throw new CryptoError('unwrap-failed', 'No se pudo abrir la clave.');
  }
}
