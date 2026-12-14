const path = require('node:path');
const { fileURLToPath } = require('node:url');
function isLocalAsset(url, buildRoot) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'data:') return /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(url) && url.length <= 700000;
    if (parsed.protocol !== 'file:') return false;
    const target = path.resolve(fileURLToPath(parsed));
    const relative = path.relative(path.resolve(buildRoot), target);
    return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
  } catch { return false; }
}
function isDevelopmentAsset(url, entryURL) {
  try {
    const target = new URL(url);
    const entry = new URL(entryURL);
    const loopback = ['127.0.0.1', 'localhost'].includes(entry.hostname);
    const sameHost = target.hostname === entry.hostname && target.port === entry.port;
    const compatibleProtocol = target.protocol === entry.protocol || (entry.protocol === 'http:' && target.protocol === 'ws:') || (entry.protocol === 'https:' && target.protocol === 'wss:');
    return loopback && sameHost && compatibleProtocol;
  } catch { return false; }
}
function isTrustedSender(event, win, entryURL) {
  return Boolean(win && !win.isDestroyed() && event.sender === win.webContents && event.senderFrame === win.webContents.mainFrame && event.senderFrame.url === entryURL);
}
module.exports = { isLocalAsset, isDevelopmentAsset, isTrustedSender };
