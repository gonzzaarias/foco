// Genera los íconos de Tramo (T de geometría positiva + punto cuadrado sobre mosaico pizarra), según la guía de marca.
// - Escritorio y favicon: public/foco-app.ico, public/favicon.ico y public/foco-app-icon.svg (nombres internos sin cambios).
// - PWA: tramo-icono-192.png y tramo-icono-512.png (reales, del tamaño que dicen), versiones «maskable»
//   (fondo a sangre y T dentro de la zona segura, para que Android las recorte sin cortar la marca)
//   y apple-touch-icon.png (iPhone: cuadrado a sangre, iOS aplica sus propias esquinas).
// Uso: npx electron scripts/build-icons.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const publicDir = path.join(__dirname, '..', 'public');
const INK = '#232D3B';
const T = (transform) => `<g transform="${transform}">
    <rect x="10" y="12" width="44" height="14" rx="4" fill="#FFFFFF"/>
    <rect x="21" y="30" width="14" height="22" rx="4" fill="#FFFFFF"/>
    <rect x="41" y="39" width="13" height="13" rx="3.5" fill="#F2C6B6"/>
  </g>`;
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512">\n  ${body}\n</svg>`;
// Ícono normal: mosaico con esquinas redondeadas.
const SVG = svg(`<rect width="64" height="64" rx="16" fill="${INK}"/>\n  ${T('translate(4, 4) scale(0.875)')}`);
// Maskable: fondo a sangre; la T ocupa ~60 % del lado (la zona segura es un círculo del 80 %).
const SVG_MASKABLE = svg(`<rect width="64" height="64" fill="${INK}"/>\n  ${T('translate(32 32) scale(0.87) translate(-32 -32)')}`);
// iPhone: a sangre y la T un poco más grande (iOS redondea las esquinas).
const SVG_APPLE = svg(`<rect width="64" height="64" fill="${INK}"/>\n  ${T('translate(32 32) scale(0.95) translate(-32 -32)')}`);

const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

function packIco(images) {
  const header = Buffer.alloc(6); header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  let offset = 6 + images.length * 16;
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt16LE(1, 4); entry.writeUInt16LE(32, 6); entry.writeUInt32LE(png.length, 8); entry.writeUInt32LE(offset, 12);
    offset += png.length; return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map(image => image.png)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,<body></body>');
  const draw = async (source, size) => {
    const dataUrl = await win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${size}; const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, ${size}, ${size}); resolve(c.toDataURL('image/png')); };
      img.onerror = () => reject(new Error('No se pudo dibujar el SVG'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(source)});
    })`);
    return Buffer.from(dataUrl.split(',')[1], 'base64');
  };
  // En Windows, sobrescribir un archivo existente a veces falla (EPERM) si algo lo tiene abierto: se borra y se vuelve a crear.
  // Si un archivo sigue bloqueado, avisa y sigue con los demás (se puede volver a correr cuando se libere).
  const write = (name, buffer) => {
    const target = path.join(publicDir, name);
    try { fs.rmSync(target, { force: true }); fs.writeFileSync(target, buffer); }
    catch (error) { console.warn(`AVISO: no se pudo escribir ${name} (${error.code}). Cerrá lo que lo tenga abierto y volvé a correr el script.`); }
  };

  const images = [];
  for (const size of ICO_SIZES) images.push({ size, png: await draw(SVG, size) });
  const ico = packIco(images);
  write('foco-app.ico', ico);
  write('favicon.ico', ico);
  write('foco-app-icon.svg', SVG);

  write('tramo-icono-192.png', await draw(SVG, 192));
  write('tramo-icono-512.png', await draw(SVG, 512));
  write('tramo-icono-maskable-192.png', await draw(SVG_MASKABLE, 192));
  write('tramo-icono-maskable-512.png', await draw(SVG_MASKABLE, 512));
  write('apple-touch-icon.png', await draw(SVG_APPLE, 180));
  console.log(`Íconos generados: ico (${images.map(i => i.size).join(', ')} px, ${Math.round(ico.length / 1024)} KB) y PWA 192/512, maskable 192/512 y apple-touch 180.`);
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
