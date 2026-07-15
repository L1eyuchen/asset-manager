const { app, BrowserWindow, ipcMain, dialog, shell, protocol, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

let USER_DATA = '';
let DB_PATH = '';

let mainWindow = null;
let db = { assets: [], projects: {}, trash: [] };

// 回收站保留期（天）：超过此时间的回收站项目在刷新时自动清理
const TRASH_TTL_DAYS = 30;

// 缩略图方案：渲染进程直接读取原文件 / 视频取首帧，无需 sharp/ffmpeg，
// 不依赖原生编译（MSVC），也不向 C 盘写入任何缩略图缓存。

// ---------- 数据存储 ----------
function loadDB() {
  try {
    const d = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
    if (!d.assets) d.assets = [];
    if (!d.projects || typeof d.projects !== 'object') d.projects = {};
    if (!Array.isArray(d.trash)) d.trash = [];
    return d;
  } catch (e) {
    return { assets: [], projects: {} };
  }
}
// 反向兼容：把“只存在于资产上、但还没有元信息”的项目补进 projects
function ensureProjects() {
  db.assets.forEach((a) => {
    const nm = (a.project || '').trim();
    if (nm && !db.projects[nm]) db.projects[nm] = { name: nm, purposes: [], createdAt: 0 };
  });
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
// 清理超过保留期的回收站项目；返回清理数量（内部已按需 saveDB）
function cleanupTrash() {
  const now = Date.now();
  const ttl = TRASH_TTL_DAYS * 24 * 3600 * 1000;
  const before = db.trash.length;
  db.trash = db.trash.filter((x) => (now - (x.removedAt || now)) < ttl);
  const purged = before - db.trash.length;
  if (purged) saveDB();
  return purged;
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

// ---------- 重复检测：按路径 / 按 大小+文件名 分组 ----------
function findDuplicates() {
  const norm = (p) => (p || '').replace(/\\/g, '/').toLowerCase().trim();
  const groups = [];
  const used = new Set(); // 已被“同路径”组占用的 id，避免重复计入
  // 1) 完全相同的路径（同一文件被收录两次）
  const byPath = {};
  db.assets.forEach((a) => { const k = norm(a.path); (byPath[k] = byPath[k] || []).push(a); });
  Object.values(byPath).forEach((g) => {
    if (g.length > 1) { groups.push({ reason: 'same-path', items: g }); g.forEach((x) => used.add(x.id)); }
  });
  // 2) 文件名 + 大小 相同（很可能是同一份文件的不同副本）
  const bySizeName = {};
  db.assets.forEach((a) => {
    if (used.has(a.id)) return;
    const k = (a.size || 0) + '::' + (a.name || '').toLowerCase();
    (bySizeName[k] = bySizeName[k] || []).push(a);
  });
  Object.values(bySizeName).forEach((g) => { if (g.length > 1) groups.push({ reason: 'same-size-name', items: g }); });
  return groups;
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
    icon: path.join(__dirname, 'assets', 'logo', 'icon.ico'), // 任务栏 / 窗口图标（暗夜金 logo）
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
  // 应用信息（关于页用）：版本号取自 package.json，名称取自 productName / name
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), name: app.getName() }));
  ipcMain.handle('assets:add', async (e, paths) => addPaths(paths || []));
  ipcMain.handle('assets:scan', async (e, dir) => {
    if (!dir) return { added: [], skipped: 0 };
    const collector = [];
    await scanDir(dir, 4, collector);
    return addPaths(collector);
  });
  ipcMain.handle('assets:remove', (e, id) => {
    const i = db.assets.findIndex((x) => x.id === id);
    if (i < 0) return false;
    const a = db.assets[i];
    db.assets.splice(i, 1);
    db.trash.push({ ...a, removedAt: Date.now() });
    saveDB();
    return true;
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
    const had = Object.prototype.hasOwnProperty.call(db.projects, name);
    if (had) delete db.projects[name];
    if (n || had) saveDB();
    return n;
  });
  // 项目元信息（含用途标签）列表：合并 db.projects 与资产上出现的项目名
  ipcMain.handle('project:list', () => {
    const set = new Set(Object.keys(db.projects));
    db.assets.forEach((a) => { const nm = (a.project || '').trim(); if (nm) set.add(nm); });
    const list = [...set].map((name) => ({
      name,
      purposes: (db.projects[name] && db.projects[name].purposes) || [],
      createdAt: (db.projects[name] && db.projects[name].createdAt) || 0,
      count: db.assets.filter((a) => (a.project || '') === name).length,
    }));
    list.sort((x, y) => {
      const mx = !!db.projects[x.name], my = !!db.projects[y.name];
      if (mx !== my) return mx ? -1 : 1; // 显式创建的项目靠前
      if (x.createdAt !== y.createdAt) return (y.createdAt || 0) - (x.createdAt || 0);
      return (y.count || 0) - (x.count || 0);
    });
    return list;
  });
  ipcMain.handle('project:create', (e, name, purposes) => {
    const nm = (name || '').trim();
    if (!nm) return { ok: false, error: 'empty' };
    if (db.projects[nm]) return { ok: false, error: 'exists' };
    db.projects[nm] = { name: nm, purposes: (purposes || []).filter(Boolean), createdAt: Date.now() };
    saveDB();
    return { ok: true, project: db.projects[nm] };
  });
  ipcMain.handle('project:update', (e, name, patch) => {
    const nm = (name || '').trim();
    const cur = db.projects[nm];
    if (!cur) return { ok: false, error: 'notfound' };
    let newName = (patch.name != null ? patch.name : nm).trim();
    if (newName !== nm) {
      if (db.projects[newName]) return { ok: false, error: 'exists' };
      db.projects[newName] = { ...cur, name: newName };
      delete db.projects[nm];
      db.assets.forEach((a) => { if (a.project === nm) a.project = newName; });
    }
    if (patch.purposes) db.projects[newName].purposes = patch.purposes.filter(Boolean);
    saveDB();
    return { ok: true, project: db.projects[newName] };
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
  // 批量更新：合并 tags / purposes，直接设置 project
  ipcMain.handle('assets:batchUpdate', (e, ids, patch) => {
    const set = new Set(ids || []);
    let n = 0;
    db.assets.forEach((a) => {
      if (!set.has(a.id)) return;
      if (patch.tags) { const s = new Set(a.tags || []); patch.tags.forEach((t) => s.add(t)); a.tags = [...s]; }
      if (patch.purposes) { const s = new Set(a.purposes || []); patch.purposes.forEach((p) => s.add(p)); a.purposes = [...s]; }
      if (patch.project !== undefined) a.project = patch.project;
      n++;
    });
      if (n) saveDB();
      return n;
  });
  // 批量清除标签
  ipcMain.handle('assets:batchClearTags', (e, ids) => {
    const set = new Set(ids || []);
    let n = 0;
    db.assets.forEach((a) => {
      if (!set.has(a.id)) return;
      if (a.tags && a.tags.length) { a.tags = []; n++; }
    });
    if (n) saveDB();
    return n;
  });
  // 批量移除（移入回收站，可恢复）
  ipcMain.handle('assets:batchRemove', (e, ids) => {
    const set = new Set(ids || []);
    const moved = db.assets.filter((a) => set.has(a.id));
    if (!moved.length) return 0;
    db.assets = db.assets.filter((a) => !set.has(a.id));
    moved.forEach((a) => db.trash.push({ ...a, removedAt: Date.now() }));
    saveDB();
    return moved.length;
  });

  // ---------- 回收站 ----------
  ipcMain.handle('trash:list', () =>
    db.trash.slice().sort((a, b) => b.removedAt - a.removedAt)
  );
  ipcMain.handle('trash:restore', (e, id) => {
    const i = db.trash.findIndex((x) => x.id === id);
    if (i < 0) return false;
    const item = db.trash[i];
    delete item.removedAt;
    db.trash.splice(i, 1);
    if (!db.assets.find((x) => x.id === id)) db.assets.push(item);
    saveDB();
    return true;
  });
  ipcMain.handle('trash:purge', (e, id) => {
    const before = db.trash.length;
    db.trash = db.trash.filter((x) => x.id !== id);
    if (db.trash.length !== before) { saveDB(); return true; }
    return false;
  });
  ipcMain.handle('trash:clear', () => {
    const n = db.trash.length;
    if (n) { db.trash = []; saveDB(); }
    return n;
  });

  // ---------- 刷新状态：重新检测文件可用性 + 更新元数据 + 清理超期回收站 ----------
  ipcMain.handle('assets:refresh', () => {
    const before = new Map();
    db.assets.forEach((a) => before.set(a.id, !a.userLost && fs.existsSync(a.path)));
    let changed = 0, newLost = 0, recovered = 0;
    db.assets.forEach((a) => {
      let exists = false;
      try { exists = fs.existsSync(a.path); } catch (e) {}
      if (exists) {
        try {
          const st = fs.statSync(a.path);
          const sizeText = humanSize(st.size);
          const modifiedText = new Date(st.mtimeMs).toLocaleString('zh-CN');
          if (sizeText !== a.sizeText || modifiedText !== a.modifiedText) {
            a.size = st.size; a.sizeText = sizeText; a.modified = st.mtimeMs; a.modifiedText = modifiedText; changed++;
          }
        } catch (e) {}
      }
      const valid = !a.userLost && exists;
      const wasValid = before.get(a.id);
      if (wasValid && !valid) newLost++;
      else if (!wasValid && valid) recovered++;
    });
    const purged = cleanupTrash();
    if (changed || purged || newLost || recovered) saveDB();
    const lost = db.assets.filter((a) => !a.userLost && !fs.existsSync(a.path)).length;
    return { total: db.assets.length, changed, newLost, recovered, purged, lost };
  });
  // 重复检测
  ipcMain.handle('assets:findDuplicates', () => findDuplicates());
  // 库导出：写一份 JSON 备份到用户指定位置
  ipcMain.handle('lib:export', async () => {
    const r = await dialog.showSaveDialog(mainWindow, {
      title: '导出资产库',
      defaultPath: '资产库备份_' + new Date().toISOString().slice(0, 10) + '.json',
      filters: [{ name: 'JSON 备份', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePath) return null;
    const payload = { app: '资产管家', version: 1, exportedAt: new Date().toISOString(), assets: db.assets, projects: db.projects, trash: db.trash };
    fs.writeFileSync(r.filePath, JSON.stringify(payload, null, 2));
    return r.filePath;
  });
  // 报表导出：把前端拼好的 CSV（已含 UTF-8 BOM）写到用户指定位置
  ipcMain.handle('report:exportCsv', async (e, content) => {
    if (typeof content !== 'string') return null;
    const r = await dialog.showSaveDialog(mainWindow, {
      title: '导出资产报表',
      defaultPath: '资产报表_' + new Date().toISOString().slice(0, 10) + '.csv',
      filters: [{ name: 'CSV 报表', extensions: ['csv'] }],
    });
    if (r.canceled || !r.filePath) return null;
    fs.writeFileSync(r.filePath, content, 'utf8');
    return r.filePath;
  });
  // 库导入：读取备份 JSON 并整体替换当前库
  ipcMain.handle('lib:import', async () => {
    const r = await dialog.showOpenDialog(mainWindow, {
      title: '导入资产库',
      properties: ['openFile'],
      filters: [{ name: 'JSON 备份', extensions: ['json'] }],
    });
    if (r.canceled || !r.filePaths.length) return null;
    const raw = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
    if (!raw || !Array.isArray(raw.assets)) throw new Error('文件格式不正确：缺少 assets 数组');
    db.assets = raw.assets;
    db.projects = (raw.projects && typeof raw.projects === 'object') ? raw.projects : {};
    db.trash = (raw.trash && Array.isArray(raw.trash)) ? raw.trash : [];
    ensureProjects();
    saveDB();
    return db.assets.length;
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
  ensureProjects();
  // 启动时清理超过保留期的回收站项目
  cleanupTrash();
  registerProtocols();
  registerIpc();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
