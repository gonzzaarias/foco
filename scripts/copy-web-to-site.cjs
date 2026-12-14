const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const build = path.join(root, 'build');
const destination = path.join(root, 'site', 'web');
if (!fs.existsSync(path.join(build, 'index.html'))) throw new Error('Primero ejecutá npm run build.');
if (path.resolve(destination) !== path.join(root, 'site', 'web')) throw new Error('La ruta de destino no es segura.');
fs.rmSync(destination, { recursive: true, force: true });
fs.cpSync(build, destination, { recursive: true });
console.log('Aplicación web copiada a site/web/.');
