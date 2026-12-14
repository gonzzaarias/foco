// Automated integration test. Runs in a hidden window with a fresh disposable profile.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..', 'test-output', `electron-${Date.now()}`);
fs.mkdirSync(root, { recursive: true });
process.env.NEXO_TEST_DATA_DIR = root;
process.env.NEXO_SMOKE_TEST = '1';
const watchdog = setTimeout(() => { console.error('Electron smoke test timed out'); app.exit(1); }, 30000);
app.on('browser-window-created', (_event, win) => {
  win.webContents.on('did-fail-load', (_e, code, description) => console.error('Load failure', code, description));
  win.webContents.on('did-finish-load', async () => {
    try {
      // Read the rendered UI and exercise only the app's explicit storage bridge.
      const result = await win.webContents.executeJavaScript(`(async () => {
        const started = window.nexo.readWorkspace();
        const data = { ...started.data, name: 'Smoke test', tasks: [{id:'smoke-task',title:'Prueba local',projectId:'',date:'',done:false}] };
        const saved = window.nexo.saveWorkspace(data);
        const loaded = window.nexo.readWorkspace();
        const rejected = window.nexo.saveWorkspace({...data, tasks: [{...data.tasks[0],date:'2026-02-30'}]});
        let networkBlocked = false; try { await fetch('https://example.com'); } catch { networkBlocked = true; }
        return { bridge: typeof window.nexo.readWorkspace, initial: started.data, saved, loaded: loaded.data, rejected, networkBlocked, nodeExposed: typeof window.require, text: document.body.innerText, title: document.title };
      })()`);
      assert.equal(result.bridge, 'function'); assert.deepEqual(result.initial, {
        name: '', projects: [], tasks: [], ideas: [], learningEntries: [], videoFolders: [], videos: [],
        pomodoroSettings: { mode: 'normal', focusMinutes: 25, breakMinutes: 5, blockCount: 5, showTaskInWidget: false }, focusBlocks: [], goals: [],
      });
      assert.equal(result.saved.ok, true); assert.equal(result.loaded.tasks[0].title, 'Prueba local'); assert.equal(result.rejected.ok, false);
      assert.equal(result.nodeExposed, 'undefined'); assert.equal(result.networkBlocked, true); assert.match(result.text, /Tramo/); assert.match(result.text, /¿Qué querés hacer\?/); assert.ok(!result.text.includes('Gemini'));
      assert.equal(result.title, 'Tramo');
      assert.ok(fs.existsSync(path.join(root, 'data', 'workspace.json')));
      fs.writeFileSync(path.join(root, 'smoke-result.json'), JSON.stringify({ passed: true, storage: true, networkBlocked: true, sandbox: win.webContents.getLastWebPreferences().sandbox }));
      console.log('PASS Electron: bundled UI, isolated bridge, local persistence, validation, network blocked.');
      clearTimeout(watchdog); app.exit(0);
    } catch (error) { console.error(error); clearTimeout(watchdog); app.exit(1); }
  });
});
require('./main.cjs');
