// Ayuda solo para pruebas: la versión de Jest del proyecto no trae DOMException ni structuredClone,
// que fake-indexeddb necesita. Debe importarse ANTES de fake-indexeddb.
const v8 = require('v8');

if (typeof globalThis.DOMException === 'undefined') {
  globalThis.DOMException = class DOMException extends Error {
    constructor(message = '', name = 'Error') { super(message); this.name = name; }
  };
}
if (typeof globalThis.structuredClone === 'undefined') {
  globalThis.structuredClone = value => v8.deserialize(v8.serialize(value));
}

module.exports = {
  // Una fábrica nueva de IndexedDB (base limpia) por prueba.
  newFactory() { const { IDBFactory } = require('fake-indexeddb'); return new IDBFactory(); },
  objectStoreClass() { return require('fake-indexeddb').IDBObjectStore; }
};
