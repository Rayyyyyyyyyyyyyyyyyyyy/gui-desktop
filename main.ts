// Electron shell: one window per repository, all served by one localhost server.
import { app, BrowserWindow, Menu, dialog, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { start } from './server.ts';
import type { RunningServer } from './server.ts';

let server: RunningServer | undefined;
const repoOf = new Map<BrowserWindow, string | null>(); // BrowserWindow -> repo path, or null for an empty window

const recentFile = () => path.join(app.getPath('userData'), 'recent.json');

function readRecent(): string[] {
  try {
    const list = JSON.parse(fs.readFileSync(recentFile(), 'utf8'));
    return Array.isArray(list) ? list.filter((r) => typeof r === 'string') : [];
  } catch {
    return [];
  }
}

function addRecent(repo: string) {
  const list = [repo, ...readRecent().filter((r) => r !== repo)].slice(0, 10);
  fs.mkdirSync(path.dirname(recentFile()), { recursive: true });
  fs.writeFileSync(recentFile(), JSON.stringify(list, null, 2));
  buildMenu();
}

function load(win: BrowserWindow, repo: string | null) {
  repoOf.set(win, repo);
  // server is set before the first window opens.
  win.loadURL(`${server!.url}/?${new URLSearchParams({ ...(repo ? { repo } : {}), token: server!.token })}`);
  if (repo) addRecent(repo);
}

function openRepo(repo: string | null) {
  for (const [win, r] of repoOf) if (r === repo) return win.focus();
  const focused = BrowserWindow.getFocusedWindow();
  if (focused && repoOf.get(focused) === null) return load(focused, repo);
  const win = new BrowserWindow({
    width: 1440, height: 900, backgroundColor: '#212121',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.on('closed', () => repoOf.delete(win));
  // app.openRepo navigates in place (Clone opens the new repo this way): follow it so Open Recent and window reuse stay right.
  win.webContents.on('did-navigate', (_, url) => {
    const repo = new URL(url).searchParams.get('repo');
    if (repo && path.isAbsolute(repo) && repoOf.get(win) !== repo) { repoOf.set(win, repo); addRecent(repo); }
  });
  load(win, repo);
}

async function openDialog() {
  const { canceled, filePaths } = await dialog.showOpenDialog({ properties: ['openDirectory'] });
  if (!canceled && filePaths[0]) openRepo(filePaths[0]);
}

function buildMenu() {
  const recent = readRecent();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] },
    {
      label: 'File',
      submenu: [
        { label: 'Open…', accelerator: 'CmdOrCtrl+O', click: () => openDialog() },
        { label: 'Open Recent', submenu: recent.length ? recent.map((r) => ({ label: r, click: () => openRepo(r) })) : [{ label: 'No recent repositories', enabled: false }] },
        { type: 'separator' },
        { role: 'close', accelerator: 'CmdOrCtrl+W' },
      ],
    },
    { role: 'editMenu' },
    // No reload item: ⌘R belongs to the renderer's refresh.
    { label: 'View', submenu: [{ role: 'toggleDevTools', accelerator: 'Alt+CmdOrCtrl+I' }] },
  ]));
}

app.on('web-contents-created', (_, contents) => {
  const external = (url: string) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); };
  // Pages load only after server is set.
  contents.on('will-navigate', (e, url) => {
    if (new URL(url).origin !== new URL(server!.url).origin) { e.preventDefault(); external(url); }
  });
  contents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
});

app.whenReady().then(async () => {
  server = await start({ stateDir: app.getPath('userData') });
  buildMenu();
  const last = readRecent().find((r) => fs.existsSync(r));
  openRepo(last ?? null);
});

app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) openRepo(null); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('will-quit', () => server?.close());
