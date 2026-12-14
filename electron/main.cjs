const { app, BrowserWindow, ipcMain, dialog, clipboard, shell, Menu, desktopCapturer, screen } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Store } = require('./store.cjs');
const { isLocalAsset, isDevelopmentAsset, isTrustedSender } = require('./policy.cjs');
const buildRoot = path.join(__dirname, '..', 'build');
const developmentURL = !app.isPackaged && process.env.NEXO_DEV_SERVER_URL ? new URL(process.env.NEXO_DEV_SERVER_URL).href : '';
const entryURL = developmentURL || pathToFileURL(path.join(buildRoot, 'index.html')).href;
const pomodoroMiniURL = developmentURL ? new URL('pomodoro-mini.html', developmentURL).href : pathToFileURL(path.join(buildRoot, 'pomodoro-mini.html')).href;
app.setName('Tramo');
// Keep the existing profile folder so upgrading from Nexo preserves local data.
app.setPath('userData', path.join(app.getPath('appData'), 'Nexo Offline'));
app.commandLine.appendSwitch('disable-background-networking');
// Development smoke tests can use an isolated profile without touching real data.
if (!app.isPackaged && process.env.NEXO_TEST_DATA_DIR) app.setPath('userData', path.resolve(process.env.NEXO_TEST_DATA_DIR));
let win;
let pomodoroMiniWindow;
let lastPomodoroMiniState = { phase: 'focus', remaining: 1500, total: 1500, running: false, task: '', theme: 'default' };
const lock = app.requestSingleInstanceLock();
if (!lock) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    const store = new Store(path.join(app.getPath('userData'), 'data'));
    Menu.setApplicationMenu(null);
    win = new BrowserWindow({ width: 1200, height: 830, minWidth: 800, minHeight: 620, backgroundColor: '#f5f2e9', title: 'Tramo', icon: path.join(buildRoot, 'foco-app.ico'), show: false, webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false, devTools: !app.isPackaged,
    } });
    const session = win.webContents.session;
    session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.setPermissionCheckHandler(() => false);
    session.webRequest.onBeforeRequest((details, callback) => callback({ cancel: developmentURL ? !isDevelopmentAsset(details.url, developmentURL) : !isLocalAsset(details.url, buildRoot) }));
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    win.webContents.on('will-attach-webview', event => event.preventDefault());
    const check = event => { if (!isTrustedSender(event, win, entryURL)) throw new Error('Solicitud no permitida.'); };
    const checkPomodoroMini = event => {
      if (!pomodoroMiniWindow || pomodoroMiniWindow.isDestroyed() || event.sender !== pomodoroMiniWindow.webContents || event.senderFrame !== pomodoroMiniWindow.webContents.mainFrame || event.senderFrame.url !== pomodoroMiniURL) throw new Error('Solicitud no permitida.');
    };
    ipcMain.handle('pomodoro-mini:close', event => {
      try { checkPomodoroMini(event); pomodoroMiniWindow.close(); return { ok: true }; }
      catch (error) { return { ok: false, error: error.message || 'No se pudo cerrar el widget.' }; }
    });
    ipcMain.handle('pomodoro-mini:open', async event => {
      try {
        check(event);
        if (pomodoroMiniWindow && !pomodoroMiniWindow.isDestroyed()) { pomodoroMiniWindow.show(); pomodoroMiniWindow.focus(); return { ok: true }; }
        const mainBounds = win.getBounds();
        const workArea = screen.getDisplayMatching(mainBounds).workArea;
        const x = Math.max(workArea.x, Math.min(mainBounds.x + mainBounds.width - 320, workArea.x + workArea.width - 320));
        const y = Math.max(workArea.y, Math.min(mainBounds.y + 80, workArea.y + workArea.height - 210));
        pomodoroMiniWindow = new BrowserWindow({ x, y, width: 312, height: 164, minWidth: 236, minHeight: 112, resizable: true, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: true, alwaysOnTop: true, skipTaskbar: true, title: 'Tramo · Pomodoro', autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, spellcheck: false, devTools: !app.isPackaged } });
        pomodoroMiniWindow.setAlwaysOnTop(true);
        pomodoroMiniWindow.setMenu(null);
        pomodoroMiniWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        pomodoroMiniWindow.webContents.on('will-navigate', navigationEvent => navigationEvent.preventDefault());
        pomodoroMiniWindow.once('ready-to-show', () => {
          if (pomodoroMiniWindow && !pomodoroMiniWindow.isDestroyed()) { pomodoroMiniWindow.webContents.send('pomodoro-mini:state', lastPomodoroMiniState); pomodoroMiniWindow.show(); }
        });
        pomodoroMiniWindow.on('closed', () => { pomodoroMiniWindow = null; if (win && !win.isDestroyed()) win.webContents.send('pomodoro-mini:closed'); });
        await pomodoroMiniWindow.loadURL(pomodoroMiniURL);
        return { ok: true };
      } catch (error) {
        if (pomodoroMiniWindow && !pomodoroMiniWindow.isDestroyed()) pomodoroMiniWindow.close();
        return { ok: false, error: error.message || 'No se pudo abrir la ventana compacta.' };
      }
    });
    // El widget no guarda el reloj: pide a la ventana principal que inicie o pause.
    ipcMain.on('pomodoro-mini:toggle', event => {
      try { checkPomodoroMini(event); if (win && !win.isDestroyed()) win.webContents.send('pomodoro-mini:toggle'); } catch {}
    });
    ipcMain.on('pomodoro-mini:update', (event, state) => {
      try {
        check(event);
        if (!state || !['focus', 'break'].includes(state.phase)) return;
        const remaining = Math.max(0, Math.min(86400, Number(state.remaining) || 0));
        lastPomodoroMiniState = { phase: state.phase, remaining, total: Math.max(1, Math.min(86400, Number(state.total) || remaining || 1)), running: Boolean(state.running), task: typeof state.task === 'string' ? state.task.slice(0, 200) : '', theme: ['default', 'dark', 'natural', 'warm', 'ocean'].includes(state.theme) ? state.theme : 'default' };
        if (pomodoroMiniWindow && !pomodoroMiniWindow.isDestroyed()) pomodoroMiniWindow.webContents.send('pomodoro-mini:state', lastPomodoroMiniState);
      } catch {}
    });
    const errorText = error => error.code ? 'No se pudo acceder al disco. Revisá el espacio disponible y los permisos.' : error.message;
    ipcMain.on('workspace:read', event => {
      try { check(event); event.returnValue = store.readWorkspace(); }
      catch (error) { event.returnValue = { data: null, error: errorText(error), readOnly: true }; }
    });
    ipcMain.on('workspace:save', (event, data) => {
      try { check(event); store.saveWorkspace(data); event.returnValue = { ok: true }; }
      catch (error) { event.returnValue = { ok: false, error: errorText(error) }; }
    });
    const handle = (channel, operation) => ipcMain.handle(channel, async (event, ...args) => {
      try { check(event); return { ok: true, value: await operation(...args) }; }
      catch (error) { return { ok: false, error: errorText(error) }; }
    });
    handle('app:quit', () => { app.quit(); return true; });
    handle('manual:open', async () => {
      const manual = app.isPackaged ? path.join(process.resourcesPath, 'Manual-Tramo.pdf') : path.join(__dirname, '..', 'public', 'Manual-Tramo.pdf');
      const failure = await shell.openPath(manual);
      if (failure) throw new Error('No se pudo abrir el manual. Reinstalá Tramo o pedí una copia nueva.');
      return true;
    });
    handle('files:list', id => store.listFiles(id));
    handle('projects:delete', id => store.deleteProject(id));
    handle('files:import', async projectId => {
      const selection = await dialog.showOpenDialog(win, { title: 'Agregar archivos a Tramo', properties: ['openFile', 'multiSelections'] });
      return selection.canceled ? null : store.importFiles(projectId, selection.filePaths);
    });
    handle('files:import-dropped', (projectId, entries) => store.importBuffers(projectId, entries));
    handle('files:read', id => new Uint8Array(store.readFileBytes(id)));
    handle('screens:list', async () => {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 0, height: 0 } });
      return sources.map(source => ({ id: source.id, name: source.name.slice(0, 120), type: source.id.startsWith('screen:') ? 'Pantalla' : 'Ventana' }));
    });
    handle('screens:capture', async id => {
      if (typeof id !== 'string' || !/^(screen|window):[^\r\n]{1,200}$/.test(id)) throw new Error('La fuente de captura no es válida.');
      const hideWindow = id.startsWith('screen:') && win && !win.isDestroyed();
      if (hideWindow) { win.hide(); await new Promise(resolve => setTimeout(resolve, 180)); }
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 1920, height: 1080 } });
        const source = sources.find(item => item.id === id);
        if (!source || source.thumbnail.isEmpty()) throw new Error('No se pudo capturar esa pantalla o ventana.');
        return { image: source.thumbnail.toDataURL(), ...source.thumbnail.getSize() };
      } finally { if (hideWindow && !win.isDestroyed()) { win.show(); win.focus(); } }
    });
    handle('files:export', async id => {
      const file = store.getFile(id);
      const selection = await dialog.showSaveDialog(win, { title: 'Guardar una copia del archivo', defaultPath: file.name });
      if (selection.canceled || !selection.filePath) return null;
      store.exportFile(id, selection.filePath); return true;
    });
    handle('clipboard:read-text', () => clipboard.readText());
    handle('link:copy', url => {
      if (typeof url !== 'string' || url.length > 4096 || !['https:', 'http:'].includes(new URL(url).protocol)) throw new Error('El enlace no es válido.');
      clipboard.writeText(url); return true;
    });
    handle('link:open-external', async url => {
      let parsed; try { parsed = new URL(url); } catch { throw new Error('El enlace no es válido.'); }
      if (typeof url !== 'string' || url.length > 4096 || !['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('El enlace no es válido.');
      await shell.openExternal(parsed.href);
      return true;
    });
    handle('backup:create', async () => {
      const selection = await dialog.showOpenDialog(win, { title: 'Elegí dónde guardar la copia de seguridad', properties: ['openDirectory', 'createDirectory'] });
      return selection.canceled ? null : store.createBackup(selection.filePaths[0]);
    });
    handle('backup:restore', async () => {
      const selection = await dialog.showOpenDialog(win, { title: 'Elegí la carpeta de la copia de Tramo', properties: ['openDirectory'] });
      if (selection.canceled) return null;
      const answer = await dialog.showMessageBox(win, { type: 'question', title: 'Restaurar copia', message: '¿Reemplazar el espacio actual por esta copia?', detail: 'Antes de restaurar, Tramo conservará una copia del espacio actual si sus datos se pueden leer.', buttons: ['Cancelar', 'Restaurar'], defaultId: 0, cancelId: 0, noLink: true });
      return answer.response === 1 ? store.restoreBackup(selection.filePaths[0]) : null;
    });
    win.once('ready-to-show', () => { if (app.isPackaged || !process.env.NEXO_SMOKE_TEST) win.show(); });
    win.loadURL(entryURL).catch(() => { dialog.showErrorBox('No se pudo abrir Tramo', 'La interfaz no está compilada. Ejecutá npm run build antes de iniciar.'); app.quit(); });
  });
  app.on('window-all-closed', () => app.quit());
}
