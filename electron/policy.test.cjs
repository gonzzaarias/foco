const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { isLocalAsset, isDevelopmentAsset, isTrustedSender } = require('./policy.cjs');
test('only bundled local resources are allowed', () => {
  const root = path.resolve('build');
  assert.equal(isLocalAsset(pathToFileURL(path.join(root, 'index.html')).href, root), true);
  assert.equal(isLocalAsset(pathToFileURL(path.join(root, 'static', 'js', 'main.js')).href, root), true);
  for (const url of ['https://example.com', 'http://localhost:3000', 'ws://example.com', 'file://server/share/secret', pathToFileURL(path.resolve('secrets.txt')).href, pathToFileURL(path.resolve('build-other', 'secret.txt')).href]) assert.equal(isLocalAsset(url, root), false);
});
test('development mode allows only its loopback server and live reload socket', () => {
  const entry = 'http://127.0.0.1:3000/';
  assert.equal(isDevelopmentAsset(entry, entry), true);
  assert.equal(isDevelopmentAsset('http://127.0.0.1:3000/static/js/bundle.js', entry), true);
  assert.equal(isDevelopmentAsset('ws://127.0.0.1:3000/ws', entry), true);
  for (const url of ['https://example.com', 'http://127.0.0.1:4000', 'http://localhost:3000', 'file:///secret.txt']) assert.equal(isDevelopmentAsset(url, entry), false);
});
test('IPC rejects subframes and other senders', () => {
  const mainFrame = { url: 'file:///app/index.html' }; const webContents = { mainFrame }; const win = { isDestroyed: () => false, webContents };
  assert.equal(isTrustedSender({ sender: webContents, senderFrame: mainFrame }, win, mainFrame.url), true);
  assert.equal(isTrustedSender({ sender: webContents, senderFrame: { url: mainFrame.url } }, win, mainFrame.url), false);
  assert.equal(isTrustedSender({ sender: {}, senderFrame: mainFrame }, win, mainFrame.url), false);
});
