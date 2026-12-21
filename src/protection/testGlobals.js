// Solo para pruebas de la aplicación completa: da a jsdom un IndexedDB y un WebCrypto reales (de fake-indexeddb y de Node).
// Debe importarse ANTES que la aplicación, porque el espacio protegido toma estas APIs al cargarse.
const { newFactory } = require('./testIdb');
const { webcrypto } = require('crypto');
const { TextEncoder: NodeEncoder, TextDecoder: NodeDecoder } = require('util');

if (typeof globalThis.TextEncoder === 'undefined') globalThis.TextEncoder = NodeEncoder;
if (typeof globalThis.TextDecoder === 'undefined') globalThis.TextDecoder = NodeDecoder;
const factory = newFactory();
Object.defineProperty(globalThis, 'indexedDB', { configurable: true, writable: true, value: factory });
Object.defineProperty(window, 'indexedDB', { configurable: true, writable: true, value: factory });
Object.defineProperty(window, 'crypto', { configurable: true, value: webcrypto });
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
module.exports = { factory };
