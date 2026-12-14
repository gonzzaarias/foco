// Genera public/Manual-Tramo.pdf a partir de MANUAL_USUARIO.md usando Electron (sin dependencias extra).
// Uso: npx electron scripts/build-manual.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const escapeHtml = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = text => escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/“([^”]+)”/g, '“$1”');

function markdownToHtml(markdown) {
  const out = []; let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trimEnd();
    let match;
    if (!line.trim()) { close(); continue; }
    if ((match = line.match(/^# (.+)/))) { close(); out.push(`<h1>${inline(match[1])}</h1>`); continue; }
    if ((match = line.match(/^## (.+)/))) { close(); out.push(`<h2>${inline(match[1])}</h2>`); continue; }
    if ((match = line.match(/^- (.+)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(match[1])}</li>`); continue; }
    if ((match = line.match(/^\d+\. (.+)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(match[1])}</li>`); continue; }
    close(); out.push(`<p>${inline(line)}</p>`);
  }
  close();
  return out.join('\n');
}

const css = `
@page { size: A4; margin: 22mm 20mm; }
body { font-family: 'Segoe UI', Arial, sans-serif; color: #233b34; font-size: 11pt; line-height: 1.6; }
h1 { font-family: Georgia, 'Times New Roman', serif; font-size: 28pt; color: #193d35; margin: 0 0 6mm; line-height: 1.1; }
h2 { font-family: Georgia, 'Times New Roman', serif; font-size: 16pt; color: #193d35; margin: 9mm 0 3mm; break-after: avoid; }
p, li { margin: 0 0 3mm; } ul, ol { padding-left: 6mm; } li { break-inside: avoid; }
code { background: #e8f0e4; padding: 0 3px; border-radius: 3px; font-size: 10pt; }
.cover { padding-bottom: 6mm; margin-bottom: 4mm; border-bottom: 2px solid #b7cdbb; color: #718178; font-size: 10pt; }
`;

app.whenReady().then(async () => {
  const markdown = fs.readFileSync(path.join(root, 'MANUAL_USUARIO.md'), 'utf8');
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><style>${css}</style></head><body>${markdownToHtml(markdown).replace('</h1>', '</h1><div class="cover">Tu día, en orden. · Versión de prueba para Windows</div>')}</body></html>`;
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;text-align:center;font-size:8px;color:#718178">Tramo · Manual de usuario · <span class="pageNumber"></span></div>', margins: { top: 0.8, bottom: 0.8, left: 0.7, right: 0.7 } });
  const target = path.join(root, 'public', 'Manual-Tramo.pdf');
  fs.writeFileSync(target, pdf);
  console.log(`Manual generado: ${target} (${Math.round(pdf.length / 1024)} KB)`);
  app.quit();
}).catch(error => { console.error(error); app.exit(1); });
