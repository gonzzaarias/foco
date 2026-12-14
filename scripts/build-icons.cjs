// Genera los íconos de Tramo (T de geometría positiva + punto cuadrado sobre mosaico pizarra), según la guía de marca.
// Reemplaza public/foco-app.ico, public/favicon.ico y public/foco-app-icon.svg (nombres internos sin cambios).
// Uso: npx electron scripts/build-icons.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const publicDir = path.join(__dirname, '..', 'public');
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="512" height="512">
  <rect width="64" height="64" rx="16" fill="#232D3B"/>
  <g transform="translate(4, 4) scale(0.875)">
    <rect x="10" y="12" width="44" height="14" rx="4" fill="#FFFFFF"/>
    <rect x="21" y="30" width="14" height="22" rx="4" fill="#FFFFFF"/>
    <rect x="41" y="39" width="13" height="13" rx="3.5" fill="#F2C6B6"/>
  </g>
</svg>`;
const SIZES = [16, 24, 32, 48, 64, 128, 256];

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
  const images = [];
  for (const size of SIZES) {
    const dataUrl = await win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = ${size}; const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, ${size}, ${size}); resolve(c.toDataURL('image/png')); };
      img.onerror = () => reject(new Error('No se pudo dibujar el SVG'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(${JSON.stringify(SVG)});
    })`);
    images.push({ size, png: Buffer.from(dataUrl.split(',')[1], 'base64') });
  }
  const ico = packIco(images);
  fs.writeFileSync(path.join(publicDir, 'foco-app.ico'), ico);
  fs.writeFileSync(path.join(publicDir, 'favicon.ico'), ico);
  fs.writeFileSync(path.join(publicDir, 'foco-app-icon.svg'), SVG);
  fs.writeFileSync(path.join(publicDir, 'tramo-icono-512.png'), images[images.length - 1].png);
  console.log(`Íconos generados (${images.map(i => i.size).join(', ')} px, ${Math.round(ico.length / 1024)} KB).`);
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
