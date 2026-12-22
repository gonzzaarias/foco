const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const build = path.join(root, 'build');
const destination = path.join(root, 'dist');

function copyTree(source, target) {
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else if (entry.isFile()) fs.copyFileSync(from, to);
  }
}

if (!fs.existsSync(path.join(build, 'index.html'))) throw new Error('Primero ejecutá npm run build.');
if (path.resolve(destination) !== path.join(root, 'dist')) throw new Error('La ruta de destino no es segura.');

fs.rmSync(destination, { recursive: true, force: true });
fs.mkdirSync(destination, { recursive: true });

for (const name of ['index.html', 'styles.css', 'foco-mark.svg', 'Tramo-svg.svg', 'apple-touch-icon.png', 'favicon-96x96.png', 'robots.txt', 'sitemap.xml']) {
  const source = path.join(root, name);
  if (fs.existsSync(source)) fs.copyFileSync(source, path.join(destination, name));
}
for (const name of ['novedades', 'descargar']) {
  const source = path.join(root, name);
  if (fs.existsSync(source)) copyTree(source, path.join(destination, name));
}
copyTree(build, path.join(destination, 'web'));

// Tramo Web consulta el título, el canal y la miniatura de YouTube y reproduce sus videos (youtube-nocookie.com) para mostrar la duración; Tramo de escritorio no (su CSP queda en connect-src 'none').
const webIndex = path.join(destination, 'web', 'index.html');
const webHtml = fs.readFileSync(webIndex, 'utf8');
if (!webHtml.includes("connect-src 'none'")) throw new Error('No se encontró connect-src en la política de seguridad.');
if (!webHtml.includes("frame-src 'none'")) throw new Error('No se encontró frame-src en la política de seguridad.');
fs.writeFileSync(webIndex, webHtml.replace("connect-src 'none'", "connect-src https://www.youtube.com https://i.ytimg.com").replace("frame-src 'none'", "frame-src https://www.youtube-nocookie.com"));
console.log('Sitio Tramo preparado en dist/, con la app en dist/web/.');
