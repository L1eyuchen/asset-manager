const { app, BrowserWindow, ipcMain, dialog, shell, protocol, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

let USER_DATA = '';
let DB_PATH = '';

let mainWindow = null;
let db = { assets: [] };

// 缩略图方案：渲染进程直接读取原文件 / 视频取首帧，无需 sharp/ffmpeg，
// 不依赖原生编译（MSVC），也不向 C 盘写入任何缩略图缓存。

// ---------- 数据存储 ----------
function loadDB() {
  try {
    const d = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    if (!d.assets) d.assets = [];
    return d;
  } catch (e) {
    return { assets: [] };
  }
}
function saveDB() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

// ---------- 文件分类 ----------
const EXT_MAP = {
  // 图片
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image', bmp: 'image',
  webp: 'image', heic: 'image', heif: 'image', svg: 'image', tiff: 'image', tif: 'image',
  // 音频
  mp3: 'audio', wav: 'audio', flac: 'audio', aac: 'audio', m4a: 'audio', ogg: 'audio', wma: 'audio',
  // 视频
  mp4: 'video', mkv: 'video', mov: 'video', avi: 'video', webm: 'video', flv: 'video', wmv: 'video', m4v: 'video',
  // 文档（Word / 纯文本 / 富文本）
  doc: 'doc', docx: 'doc', txt: 'doc', rtf: 'doc',
  // Markdown 文档（独立成类）
  md: 'md',
  // 演示
  ppt: 'ppt', pptx: 'ppt',
  // 表格
  xls: 'excel', xlsx: 'excel', csv: 'excel',
  // PDF
  pdf: 'pdf',
  // 压缩包
  zip: 'archive', rar: 'archive', '7z': 'archive', tar: 'archive', gz: 'archive',
  // 设计 / 素材
  psd: 'design', ai: 'design', sketch: 'design', fig: 'design', cdr: 'design',
  dwg: 'design', dxf: 'design', cad: 'design', '3ds': 'design', blend: 'design',
};
const CAT_LABEL = {
  image: '图片', audio: '音频', video: '视频', doc: '文档', md: 'MD文档', ppt: '演示',
  excel: '表格', pdf: 'PDF', archive: '压缩包', design: '设计', other: '其他',
};

function categoryOf(filePath) {
  const ext = path.extname(filePath).replace('.', '').toLowerCase();
  return EXT_MAP[ext] || 'other';
}
function humanSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return (bytes / Math.pow(1024, i)).toFixed(i ? 1 : 0) + ' ' + u[i];
}

// ---------- 网络路径(UNC)守卫：禁止收录网络/远程路径 ----------
function isUnc(p) {
  if (!p) return true;
  // Windows 网络路径 \\server\share 或类 Unix 网络挂载 //server/share
  if (p.startsWith('\\\\') || p.startsWith('//')) return true;
  // 其它协议（http/ftp/ssh 等）一律拒绝
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) return true;
  return false;
}

// ---------- 收录核心 ----------
async function buildAsset(filePath) {
  let stat;
  try { stat = fs.statSync(filePath); } catch (e) { return null; }
  if (!stat.isFile()) return null;
  const id = crypto.randomUUID();
  const asset = {
    id,
    name: path.basename(filePath),
    path: filePath,
    category: categoryOf(filePath),
    size: stat.size,
    sizeText: humanSize(stat.size),
    modified: stat.mtimeMs,
    modifiedText: new Date(stat.mtimeMs).toLocaleString('zh-CN'),
    addedAt: Date.now(),
    tags: [],
    note: '',
    purposes: [],   // 用途标签（手动）：工作 / 个人 / 学习 / 自定义
    project: '',    // 所属项目（手动，'' = 未归类）
  };
  return asset;
}

async function addPaths(paths) {
  const added = [];
  let skipped = 0;
  for (const p of paths) {
    if (isUnc(p)) { skipped++; continue; } // 拒绝网络路径，避免远程执行风险
    const a = await buildAsset(p);
    if (a) { db.assets.push(a); added.push(a); }
  }
  saveDB();
  return { added, skipped };
}

async function scanDir(dir, depth, collector) {
  if (depth <= 0 || collector.length > 6000) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!/node_modules|@eaDir|\.git|\$Recycle\.Bin/i.test(e.name)) {
        await scanDir(full, depth - 1, collector);
      }
    } else if (e.isFile()) {
      collector.push(full);
    }
  }
}

// ---------- 协议（原文件媒体流 / 直接按路径提供原文件，避免暴露真实路径） ----------
function registerProtocols() {
  protocol.registerFileProtocol('assetmedia', (request, cb) => {
    const id = decodeURIComponent(request.url.replace('assetmedia://', '').split('?')[0]);
    const a = db.assets.find((x) => x.id === id);
    if (a && fs.existsSync(a.path)) cb({ path: a.path }); else cb({ error: 404 });
  });
  // 直接按绝对路径提供原文件（图片缩略图 / 视频首帧源），不写任何缓存
  protocol.registerFileProtocol('assetfile', (request, cb) => {
    try {
      let raw = decodeURIComponent(request.url.replace('assetfile://', ''));
      if (raw.startsWith('/')) raw = raw.slice(1); // 规范化可能的前导斜杠
      if (!path.isAbsolute(raw)) return cb({ error: 403 });
      const norm = path.normalize(raw);
      if (norm.includes('..')) return cb({ error: 403 }); // 防目录穿越
      if (!fs.existsSync(norm)) return cb({ error: 404 });
      cb({ path: norm });
    } catch (e) { cb({ error: 500 }); }
  });
}

// ---------- 窗口 ----------
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 920,
    minHeight: 600,
    frame: false, // 去掉原生 Windows 窗口边框，使用自定义标题栏
    autoHideMenuBar: true,
    backgroundColor: '#F6F5F2',
    title: '资产管家',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  // 窗口最大化/还原时通知渲染层，用于切换按钮图标与去掉圆角
  mainWindow.on('maximize', () => mainWindow.webContents.send('win:maximized-change', true));
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('win:maximized-change', false));
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

// ---------- IPC ----------
function registerIpc() {
  ipcMain.handle('dialog:addFiles', async () => {
    const r = await dialog.showOpenDialog(mainWindow, {
      title: '选择要收录的文件',
      properties: ['openFile', 'multiSelections'],
    });
    return r.canceled ? [] : r.filePaths;
  });
  ipcMain.handle('dialog:addFolder', async () => {
    const r = await dialog.showOpenDialog(mainWindow, {
      title: '选择要扫描的文件夹',
      properties: ['openDirectory'],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('assets:list', () =>
    db.assets.map((a) => ({ ...a, lost: !fs.existsSync(a.path) || !!a.userLost }))
  );
  ipcMain.handle('assets:add', async (e, paths) => addPaths(paths || []));
  ipcMain.handle('assets:scan', async (e, dir) => {
    if (!dir) return { added: [], skipped: 0 };
    const collector = [];
    await scanDir(dir, 4, collector);
    return addPaths(collector);
  });
  ipcMain.handle('assets:remove', (e, id) => {
    const before = db.assets.length;
    db.assets = db.assets.filter((a) => a.id !== id);
    if (db.assets.length !== before) {
      saveDB();
      return true;
    }
    return false;
  });
  ipcMain.handle('assets:setLost', (e, id, val) => {
    const a = db.assets.find((x) => x.id === id);
    if (!a) return false;
    a.userLost = !!val; // 用户手动标记/解除“失效”
    saveDB();
    return true;
  });
  // 删除项目：把该项目下所有资产的 project 清空（变为未归类），不删除原文件
  ipcMain.handle('assets:deleteProject', (e, name) => {
    let n = 0;
    db.assets.forEach((a) => { if (a.project === name) { a.project = ''; n++; } });
    if (n) saveDB();
    return n;
  });
  ipcMain.handle('assets:update', (e, id, patch) => {
    const a = db.assets.find((x) => x.id === id);
    if (!a) return false;
    if (patch.tags !== undefined) a.tags = patch.tags;
    if (patch.note !== undefined) a.note = patch.note;
    if (patch.name !== undefined) a.name = patch.name;
    if (patch.purposes !== undefined) a.purposes = patch.purposes;
    if (patch.project !== undefined) a.project = patch.project;
    saveDB();
    return true;
  });
  ipcMain.handle('file:locate', (e, p) => { try { shell.showItemInFolder(p); return true; } catch (e) { return false; } });
  ipcMain.handle('file:open', (e, p) => { try { shell.openPath(p); return true; } catch (e) { return false; } });
  ipcMain.handle('copy-path', (e, p) => { try { clipboard.writeText(p || ''); return true; } catch (e) { return false; } });

  // ---------- 自定义窗口控制（无边框窗口） ----------
  ipcMain.on('win:minimize', () => { if (mainWindow) mainWindow.minimize(); });
  ipcMain.on('win:toggle-maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('win:close', () => { if (mainWindow) mainWindow.close(); });
  ipcMain.handle('win:is-maximized', () => (mainWindow ? mainWindow.isMaximized() : false));
}

// ---------- 启动 ----------
app.whenReady().then(() => {
  // 读取 Electron 默认 userData（通常在 C 盘）位置，用于一次性迁移
  const defaultUserData = app.getPath('userData');
  // 把全部用户数据改到 exe 同目录（D 盘），从此不再写 C 盘
  const newUserData = path.join(path.dirname(app.getPath('exe')), 'userData');
  // 迁移：仅当 D 盘尚无数据、且 C 盘旧数据存在时，复制过来（只读，不新增 C 盘占用）
  try {
    const oldDB = path.join(defaultUserData, 'library.json');
    const newDB = path.join(newUserData, 'library.json');
    if (fs.existsSync(oldDB) && !fs.existsSync(newDB)) {
      fs.mkdirSync(path.dirname(newDB), { recursive: true });
      fs.copyFileSync(oldDB, newDB);
    }
  } catch (e) { /* 迁移失败不影响启动 */ }
  app.setPath('userData', newUserData); // 重定向 Electron 用户目录到 D 盘
  USER_DATA = newUserData;
  DB_PATH = path.join(USER_DATA, 'library.json');
  db = loadDB();
  registerProtocols();
  registerIpc();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
