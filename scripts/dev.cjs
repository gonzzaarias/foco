const http = require('node:http');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const projectRoot = path.resolve(__dirname, '..');
const developmentURL = 'http://127.0.0.1:3000/';
const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const children = new Set();
let stopping = false;

function start(script, extraEnvironment = {}) {
  const child = spawn(npmCommand, ['run', script], {
    cwd: projectRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...extraEnvironment },
  });
  children.add(child);
  child.once('exit', () => children.delete(child));
  return child;
}

function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

function stopAll(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) stopChild(child);
  process.exit(exitCode);
}

function serverReady() {
  return new Promise(resolve => {
    const request = http.get(developmentURL, response => {
      response.resume();
      resolve(response.statusCode >= 200 && response.statusCode < 500);
    });
    request.setTimeout(500, () => request.destroy());
    request.on('error', () => resolve(false));
  });
}

async function waitForServer(webProcess) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (webProcess.exitCode !== null) throw new Error('El servidor de React se cerró antes de iniciar.');
    if (await serverReady()) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error('El servidor de React tardó demasiado en iniciar.');
}

async function main() {
  console.log('Iniciando Nexo en modo de desarrollo…');
  const web = start('dev:web', { BROWSER: 'none', HOST: '127.0.0.1', PORT: '3000' });
  await waitForServer(web);
  console.log('Servidor listo. Abriendo Nexo…');
  const electron = start('dev:electron', {
    NEXO_DEV_SERVER_URL: developmentURL,
    NEXO_TEST_DATA_DIR: path.join(projectRoot, '.dev-data'),
  });
  electron.once('exit', code => stopAll(code || 0));
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
main().catch(error => {
  console.error(error.message);
  stopAll(1);
});
