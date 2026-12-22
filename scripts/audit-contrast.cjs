// Audita el contraste del texto en la app real, por aspecto y por vista (perfil descartable).
// Uso: npx electron scripts/audit-contrast.cjs
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const profile = path.resolve(__dirname, '..', 'test-output', `audit-perfil-${Date.now()}`);
fs.mkdirSync(profile, { recursive: true });
process.env.NEXO_TEST_DATA_DIR = profile;
process.env.NEXO_SMOKE_TEST = '1';
const THEMES = ['default', 'natural', 'warm', 'ocean', 'dark'];
const VIEWS = [['create', /^Crear/], ['today', /^Hoy/], ['videos', /^Videos/], ['settings', /^Configuración/], ['ideas', /^Ideas/], ['projects', /^Proyectos/]];
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const watchdog = setTimeout(() => { console.error('Tiempo agotado'); app.exit(1); }, 170000);

const AUDIT = `(() => {
  const parse = c => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const root = document.querySelector('.app');
  function hexToRgb(h) { h = h.replace('#', ''); return 'rgb(' + [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join(',') + ')'; }
  const cs = getComputedStyle(root);
  const stops = ((cs.getPropertyValue('--ui-sky').match(/#[0-9a-fA-F]{6}/g)) || [cs.getPropertyValue('--ui-bg').trim()]).map(h => parse(hexToRgb(h)));
  const flat = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const bgOf = (el, sky) => { const layers = []; for (let n = el; n && n.nodeType === 1 && n !== root; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; } } let base = sky; for (const l of layers.reverse()) base = flat(l, base); return base; };
  const bad = new Map();
  for (const el of document.querySelectorAll('.app *')) {
    const own = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
    if (!own) continue;
    const st = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (st.visibility === 'hidden' || st.display === 'none' || !r.width || !r.height) continue;
    let fg = parse(st.color); if (!fg) continue;
    const op = Number(st.opacity); fg = { ...fg, a: fg.a * (isNaN(op) ? 1 : op) };
    let ratioValue = 99; for (const base of stops) { const bg = bgOf(el, base); ratioValue = Math.min(ratioValue, ratio(flat(fg, bg), bg)); }
    const size = parseFloat(st.fontSize); const large = size >= 24 || (size >= 18.6 && Number(st.fontWeight) >= 700);
    if (ratioValue < (large ? 3 : 4.5)) { const key = (el.parentElement ? el.parentElement.tagName.toLowerCase() + '.' + String(el.parentElement.className).split(' ').filter(Boolean).slice(0, 2).join('.') + ' > ' : '') + el.tagName.toLowerCase() + '.' + String(el.className).split(' ').filter(Boolean).slice(0, 3).join('.'); if (!bad.has(key)) bad.set(key, { key, ratio: +ratioValue.toFixed(2), text: own.slice(0, 40), color: st.color }); }
  }
  return [...bad.values()];
})()`;

app.on('browser-window-created', (_event, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      win.setSize(1280, 800);
      await win.webContents.executeJavaScript(`(() => {
        const d = new Date(); const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        const data = window.nexo.readWorkspace().data;
        window.nexo.saveWorkspace({ ...data, name: 'Gonza',
          projects: [{ id: 'p1', name: 'Tesis', description: 'Capítulo 3', notes: '', color: 'sage', links: [], parentId: null }],
          tasks: [{ id: 't1', title: 'Entregar el trabajo', projectId: '', date: today, done: false, priority: 'high' }, { id: 't3', title: 'Responder mails', projectId: '', date: today, done: true, priority: 'low' }],
          ideas: [{ id: 'i1', text: 'Una idea suelta', color: 'sage' }],
          videoFolders: [{ id: 'f1', name: 'Clases' }], videos: [{ id: 'v1', title: 'Introducción a SQL', url: 'https://example.com/a', folderId: 'f1' }] });
        localStorage.setItem('foco-welcome-seen', 'yes'); localStorage.setItem('foco-whatsnew-seen-version', '1.10.0'); localStorage.setItem('foco-intro-last-seen-date', today);
      })()`);
      const summary = {};
      for (const theme of THEMES) {
        await win.webContents.executeJavaScript(`localStorage.setItem('nexo-theme', '${theme}')`);
        win.webContents.reload();
        await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
        await wait(3000);
        for (const [view, rx] of VIEWS) {
          await win.webContents.executeJavaScript(`(() => { const nav = [...document.querySelectorAll('nav button')].find(b => ${rx}.test(b.textContent.trim())); if (nav) nav.click(); })()`);
          await wait(400);
          const bad = await win.webContents.executeJavaScript(AUDIT);
          for (const item of bad) { const k = item.key; summary[k] = summary[k] || { ...item, where: [] }; summary[k].where.push(theme + ':' + view); summary[k].ratio = Math.min(summary[k].ratio, item.ratio); }
        }
      }
      const rows = Object.values(summary).sort((a, b) => a.ratio - b.ratio);
      console.log(JSON.stringify(rows.map(r => ({ el: r.key, min: r.ratio, ej: r.text, en: [...new Set(r.where)].length + ' combinaciones', color: r.color })), null, 0).replace(/\},\{/g, '},\n{'));
      clearTimeout(watchdog); app.exit(0);
    } catch (error) { console.error(error); clearTimeout(watchdog); app.exit(1); }
  });
});
require('../electron/main.cjs');
