// Saca capturas reales de la app con cada aspecto, usando un perfil descartable (no toca tus datos).
// Uso: npx electron scripts/screenshot-themes.cjs [carpeta-de-salida]
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const out = path.resolve(process.argv[2] || path.join(__dirname, '..', 'test-output', 'capturas'));
const profile = path.resolve(__dirname, '..', 'test-output', `capturas-perfil-${Date.now()}`);
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(profile, { recursive: true });
process.env.NEXO_TEST_DATA_DIR = profile;
process.env.NEXO_SMOKE_TEST = '1';

const THEMES = ['default', 'natural', 'warm', 'ocean', 'dark'];
const VIEWS = [['create', 'crear'], ['today', 'hoy'], ['videos', 'videos'], ['settings', 'config']];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const watchdog = setTimeout(() => { console.error('Tiempo agotado'); app.exit(1); }, 120000);

app.on('browser-window-created', (_event, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      win.setSize(1280, 800);
      await win.webContents.executeJavaScript(`(() => {
        const d = new Date(); const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        const data = window.nexo.readWorkspace().data;
        window.nexo.saveWorkspace({ ...data, name: 'Gonza',
          projects: [{ id: 'p1', name: 'Tesis', description: 'Capítulo 3', notes: '', color: 'sage', links: [], parentId: null }],
          tasks: [
            { id: 't1', title: 'Entregar el trabajo de historia', projectId: '', date: today, done: false, priority: 'high' },
            { id: 't2', title: 'Leer el capítulo 4', projectId: '', date: today, done: false, priority: 'medium' },
            { id: 't3', title: 'Responder mails del cliente', projectId: '', date: today, done: true, priority: 'low' }],
          videoFolders: [{ id: 'f1', name: 'Clases' }, { id: 'f2', name: 'Para descansar' }],
          videos: [{ id: 'v1', title: 'Introducción a SQL', url: 'https://example.com/a', folderId: 'f1' }, { id: 'v2', title: 'Respiración guiada', url: 'https://example.com/b', folderId: 'f2' }] });
        localStorage.setItem('foco-welcome-seen', 'yes');
        localStorage.setItem('foco-whatsnew-seen-version', '1.10.0');
        localStorage.setItem('foco-intro-last-seen-date', today);
      })()`);
      for (const theme of THEMES) {
        await win.webContents.executeJavaScript(`localStorage.setItem('nexo-theme', '${theme}')`);
        win.webContents.reload();
        await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
        await wait(3200);
        for (const [view, label] of VIEWS) {
          await win.webContents.executeJavaScript(`(() => {
            const names = { create: /^Crear/, today: /^Hoy/, videos: /^Videos/, settings: /^Configuración/ };
            const nav = [...document.querySelectorAll('nav button')].find(b => names['${view}'].test(b.textContent.trim()));
            if (nav) nav.click();
          })()`);
          await wait(450);
          const image = await win.webContents.capturePage();
          fs.writeFileSync(path.join(out, `${theme}-${label}.png`), image.toPNG());
        }
      }
      console.log('Capturas guardadas en', out);
      clearTimeout(watchdog); app.exit(0);
    } catch (error) { console.error(error); clearTimeout(watchdog); app.exit(1); }
  });
});
require('../electron/main.cjs');
