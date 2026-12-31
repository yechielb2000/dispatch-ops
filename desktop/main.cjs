const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { extname, resolve, sep } = require('node:path');

const isDev = !app.isPackaged;
let localServer;
let updateCheckInProgress = false;
let latestUpdate = null;
const logPath = path.join(app.getPath('userData'), 'logs', 'dispatch-ops.log');

function writeLog(level, event, details = {}) {
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    const entry = JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      event,
      version: app.getVersion(),
      platform: process.platform,
      details,
    });
    fs.appendFileSync(logPath, `${entry}\n`, 'utf8');
    if (fs.statSync(logPath).size > 2 * 1024 * 1024) {
      const oldPath = `${logPath}.1`;
      fs.rmSync(oldPath, { force: true });
      fs.renameSync(logPath, oldPath);
    }
  } catch (error) {
    console.error('Could not write desktop log:', error);
  }
}

function errorDetails(error) {
  return error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : { message: String(error) };
}

process.on('uncaughtException', (error) =>
  writeLog('fatal', 'main.uncaughtException', errorDetails(error)),
);
process.on('unhandledRejection', (reason) =>
  writeLog('error', 'main.unhandledRejection', errorDetails(reason)),
);
app.on('render-process-gone', (_event, webContents, details) =>
  writeLog('fatal', 'renderer.processGone', { reason: details.reason, exitCode: details.exitCode }),
);
app.on('child-process-gone', (_event, details) =>
  writeLog('error', 'child.processGone', {
    type: details.type,
    reason: details.reason,
    exitCode: details.exitCode,
  }),
);
app.on('before-quit', () => writeLog('info', 'app.quit'));
app.on('will-quit', () => writeLog('info', 'app.willQuit'));

ipcMain.handle('desktop:open-logs', async () => {
  writeLog('info', 'logs.opened');
  await shell.openPath(path.dirname(logPath));
  return logPath;
});

let aiRuntimePromise = null;
const getAiRuntime = () => {
  if (!aiRuntimePromise) {
    aiRuntimePromise = import('./aiRuntime.mjs');
  }
  return aiRuntimePromise;
};

ipcMain.handle('ai:status', async () => {
  const runtime = await getAiRuntime();
  return runtime.isAIAvailable();
});

ipcMain.handle('ai:start-chat', async (event, payload) => {
  const runtime = await getAiRuntime();
  return runtime.startChatSession({
    ...payload,
    emit: (streamEvent) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('ai:stream-event', streamEvent);
      }
    },
  });
});

ipcMain.handle('ai:abort-chat', async (_event, requestId) => {
  const runtime = await getAiRuntime();
  runtime.abortChatSession(requestId);
});

ipcMain.handle('ai:tool-result', async (_event, payload) => {
  const runtime = await getAiRuntime();
  runtime.submitToolResult(payload);
});

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.allowPrerelease = false;

function compareVersions(left, right) {
  const parse = (version) =>
    version.split(/[.+-]/, 1)[0] ? (version.match(/\d+/g)?.map(Number) ?? []) : [];
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

ipcMain.handle('desktop:version', () => app.getVersion());
ipcMain.handle('desktop:check-updates', async () => {
  writeLog('info', 'updater.checkStarted');
  if (isDev || process.platform !== 'win32') return { status: 'unavailable' };
  if (updateCheckInProgress) return { status: 'checking' };
  updateCheckInProgress = true;
  latestUpdate = null;
  try {
    const result = await autoUpdater.checkForUpdates();
    const version = result?.updateInfo?.version;
    if (version && compareVersions(version, app.getVersion()) > 0) {
      writeLog('info', 'updater.updateAvailable', { version });
      latestUpdate = version;
      return { status: 'available', version };
    }
    writeLog('info', 'updater.current');
    return { status: 'current' };
  } catch (error) {
    writeLog('error', 'updater.checkFailed', errorDetails(error));
    return { status: 'error', message: error instanceof Error ? error.message : String(error) };
  } finally {
    updateCheckInProgress = false;
  }
});
ipcMain.handle('desktop:install-update', async () => {
  if (isDev || process.platform !== 'win32' || !latestUpdate) return { status: 'unavailable' };
  try {
    writeLog('info', 'updater.downloadStarted', { version: latestUpdate });
    await autoUpdater.downloadUpdate();
    writeLog('info', 'updater.downloadCompleted', { version: latestUpdate });
    const choice = await dialog.showMessageBox({
      type: 'question',
      buttons: ['הפעלה מחדש ועדכון', 'מאוחר יותר'],
      defaultId: 0,
      cancelId: 1,
      title: 'העדכון מוכן',
      message: `גרסה ${latestUpdate} מוכנה להתקנה. להפעיל מחדש את האפליקציה עכשיו?`,
    });
    if (choice.response === 0) {
      writeLog('info', 'updater.installAccepted', { version: latestUpdate });
      autoUpdater.quitAndInstall();
    } else {
      writeLog('info', 'updater.installDeferred', { version: latestUpdate });
    }
    latestUpdate = null;
    return { status: 'downloaded' };
  } catch (error) {
    writeLog('error', 'updater.installFailed', errorDetails(error));
    return { status: 'error', message: error instanceof Error ? error.message : String(error) };
  }
});

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

async function startLocalServer() {
  writeLog('info', 'server.starting');
  const root = resolve(__dirname, '..', 'desktop-dist');
  localServer = http.createServer((request, response) => {
    let requestPath;
    try {
      requestPath = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end('Bad request');
      return;
    }
    const requested = resolve(root, `.${requestPath}`);
    const safePath = requested === root || requested.startsWith(`${root}${sep}`);
    const candidate = safePath ? requested : path.join(root, 'index.html');
    const filePath =
      safePath && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
        ? candidate
        : path.join(root, 'index.html');
    response.setHeader(
      'Content-Type',
      contentTypes[extname(filePath)] || 'application/octet-stream',
    );
    fs.createReadStream(filePath).pipe(response);
  });
  await new Promise((resolveListen, reject) => {
    localServer.once('error', reject);
    localServer.listen(0, '127.0.0.1', resolveListen);
  });
  writeLog('info', 'server.started', { port: localServer.address().port });
  return `http://localhost:${localServer.address().port}`;
}

function createWindow() {
  writeLog('info', 'window.creating');
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 900,
    minHeight: 640,
    backgroundColor: '#f8f9fa',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    let popupUrl;
    try {
      popupUrl = new URL(url);
    } catch {
      return { action: 'deny' };
    }
    const host = popupUrl.hostname;
    const isGoogleAuth =
      popupUrl.protocol === 'https:' &&
      (host === 'accounts.google.com' ||
        host.endsWith('.firebaseapp.com') ||
        host.endsWith('.web.app'));
    const isLocalApp =
      popupUrl.protocol === 'http:' && (host === 'localhost' || host === '127.0.0.1');
    if (isGoogleAuth || isLocalApp) return { action: 'allow' };
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (isDev) {
    void window
      .loadURL('http://localhost:8081')
      .catch((error) => writeLog('error', 'window.loadFailed', errorDetails(error)));
  } else {
    void startLocalServer()
      .then((url) => window.loadURL(url))
      .catch((error) => writeLog('fatal', 'app.startFailed', errorDetails(error)));
  }

  window.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    writeLog('error', 'renderer.loadFailed', { errorCode, errorDescription, url: validatedURL });
  });
  window.webContents.on('console-message', (_event, details) => {
    if (details.level >= 2)
      writeLog('error', 'renderer.console', { level: details.level, message: details.message });
  });
  window.webContents.on('render-process-gone', (_event, details) => {
    writeLog('fatal', 'renderer.crashed', { reason: details.reason, exitCode: details.exitCode });
    if (details.reason !== 'clean-exit') {
      void dialog.showMessageBox(window, {
        type: 'error',
        title: 'Dispatch Ops',
        message: 'האפליקציה נתקלה בשגיאה וצריך להפעיל אותה מחדש.',
      });
    }
  });
}

app.whenReady().then(() => {
  writeLog('info', 'app.ready', { packaged: app.isPackaged });
  autoUpdater.on('error', (error) => writeLog('error', 'updater.error', errorDetails(error)));
  autoUpdater.on('download-progress', (progress) =>
    writeLog('info', 'updater.downloadProgress', { percent: Math.round(progress.percent) }),
  );
  autoUpdater.on('update-downloaded', (info) =>
    writeLog('info', 'updater.updateDownloaded', { version: info.version }),
  );
  autoUpdater.setFeedURL({
    provider: 'github',
    owner: 'yechielb2000',
    repo: 'dispatch-ops',
    releaseType: 'release',
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  localServer?.close();
  if (process.platform !== 'darwin') app.quit();
});
