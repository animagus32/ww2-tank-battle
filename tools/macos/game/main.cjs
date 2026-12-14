const { app, BrowserWindow, Menu, net, protocol, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const scenes = require('./scenes.json');

const origin = 'orchard://game';
const pageDir = path.join(__dirname, 'pages');
const pages = new Set(Object.keys(scenes).map(name => `/${name}`));

// A stable origin keeps the same garage settings if the .app is moved or rebuilt.
protocol.registerSchemesAsPrivileged([
    { scheme: 'orchard', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

function gamePage(address) {
    const url = new URL(address);
    return url.protocol === 'orchard:' && url.host === 'game' && pages.has(url.pathname);
}

function openReference(address) {
    if (new URL(address).protocol === 'https:') shell.openExternal(address).catch(console.warn);
}

function openGame(page = 'tank-battle.html') {
    const window = new BrowserWindow({
        width: 1440, height: 900, minWidth: 800, minHeight: 600,
        backgroundColor: '#131c18',
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    window.webContents.on('will-navigate', event => {
        if (gamePage(event.url)) return;
        event.preventDefault();
        openReference(event.url);
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
        openReference(url);
        return { action: 'deny' };
    });
    window.loadURL(`${origin}/${page}`);
}

function switchScene(page) {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) return openGame(page);
    const current = window.webContents.getURL();
    if (!current || new URL(current).pathname !== `/${page}`) window.loadURL(`${origin}/${page}`);
    window.show();
}

app.whenReady().then(() => {
    protocol.handle('orchard', request => {
        if (!gamePage(request.url)) return new Response(null, { status: 404 });
        const filename = path.join(pageDir, new URL(request.url).pathname.slice(1));
        return net.fetch(pathToFileURL(filename).href);
    });
    const lang = app.getLocale().startsWith('zh') ? 'zh' : 'en';
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        { role: 'appMenu' }, { role: 'editMenu' },
        { label: lang === 'zh' ? '场景' : 'Scenes', submenu: Object.entries(scenes).map(([page, labels]) => ({
            label: labels[lang], click: () => switchScene(page),
        })) },
        { label: lang === 'zh' ? '显示' : 'View', submenu: [{ role: 'togglefullscreen' }] },
        { role: 'windowMenu' },
    ]));
    openGame();
    app.on('activate', () => {
        if (!BrowserWindow.getAllWindows().length) openGame();
    });
});

app.on('window-all-closed', () => app.quit());
