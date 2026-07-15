// ===================== 数据服务层（前后端分离的契约层） =====================
// 这是整个前端唯一与“后端”对话的地方。Vue 组件只调用这里的方法，
// 永远不直接碰 window.api。好处：
//   1) 界面不关心数据从哪来（真实文件系统 or 模拟数据）；
//   2) 同一套前端代码，既能在桌面程序里跑，也能在浏览器里预览。
//
// 它会自动判断运行环境：
//   - 有 window.api  → 说明在 Electron 桌面程序里 → 走真实后端
//   - 没有 window.api → 说明在浏览器预览里       → 走模拟后端
(function () {
  const hasBackend = !!(window.api && typeof window.api.listAssets === 'function');

  // ---------- 通用工具 ----------
  function humanSize(bytes) {
    if (!bytes && bytes !== 0) return '';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, i)).toFixed(i ? 1 : 0) + ' ' + u[i];
  }
  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
  // 网络/远程路径守卫：拒绝 UNC（\\server\share）、网络挂载（//server）及一切协议路径
  function isUnc(p) {
    if (!p) return true;
    if (p.startsWith('\\\\') || p.startsWith('//')) return true;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) return true;
    return false;
  }

  // ============================================================
  //  后端适配器 A：真实文件系统（Electron 桌面程序）
  // ============================================================
  const realBackend = {
    isMock: false,
    async list() { return await window.api.listAssets(); },
    async addFiles() { return await window.api.addFiles(); },
    async addFolder() { return await window.api.addFolder(); },
    // 返回 { added:[...], skipped:n } —— skipped 为被 UNC 守卫拒绝的网络路径数
    async addAssets(paths) { return await window.api.addAssets(paths); },
    async scan(dir) { return await window.api.scan(dir); },
    async remove(id) { return await window.api.remove(id); },
    async update(id, patch) { return await window.api.update(id, patch); },
    async setLost(id, val) { return await window.api.setLost(id, val); },
    async deleteProject(name) { return await window.api.deleteProject(name); },
    async trashList() { return await window.api.trashList(); },
    async trashRestore(id) { return await window.api.trashRestore(id); },
    async trashPurge(id) { return await window.api.trashPurge(id); },
    async trashClear() { return await window.api.trashClear(); },
    async refresh() { return await window.api.refresh(); },
    async listProjects() { return await window.api.listProjects(); },
    async createProject(name, purposes) { return await window.api.createProject(name, purposes); },
    async updateProject(name, patch) { return await window.api.updateProject(name, patch); },
    async batchUpdate(ids, patch) { return await window.api.batchUpdate(ids, patch); },
    async batchClearTags(ids) { return await window.api.batchClearTags(ids); },
    async batchRemove(ids) { return await window.api.batchRemove(ids); },
    async findDuplicates() { return await window.api.findDuplicates(); },
    async exportLib() { return await window.api.exportLib(); },
    async importLib() { return await window.api.importLib(); },
    async exportCsv(content) { return await window.api.exportCsv(content); },
    async locate(p) { return await window.api.locate(p); },
    async open(p) { return await window.api.open(p); },
    async copyPath(p) { return await window.api.copyPath(p); },
    async appInfo() { return await window.api.appInfo(); },
    thumbUrl(a) {
      // 图片：渲染层直接读取原文件（assetfile 协议），无需缩略图缓存
      if (a.category === 'image') return `assetfile://${encodeURIComponent(a.path)}`;
      return null; // 视频/音频/文档由渲染层用 mediaUrl 或类型图标展示
    },
    mediaUrl(a) { return `assetmedia://${a.id}`; },
    // 自定义窗口控制（无边框窗口），守卫缺失的 api.win
    win: {
      minimize: () => { if (window.api && window.api.win) window.api.win.minimize(); },
      toggleMaximize: () => { if (window.api && window.api.win) window.api.win.toggleMaximize(); },
      close: () => { if (window.api && window.api.win) window.api.win.close(); },
      isMaximized: async () => { if (window.api && window.api.win) return await window.api.win.isMaximized(); return false; },
      onMaximizedChange: (cb) => { if (window.api && window.api.win) window.api.win.onMaximizedChange(cb); },
    },
  };

  // ============================================================
  //  后端适配器 B：模拟数据（浏览器预览，用 localStorage 持久化）
  // ============================================================
  const LS_KEY = 'am_preview_assets';
  const LS_PROJ = 'am_preview_projects';
  const LS_TRASH = 'am_preview_trash';
  const mockBackend = {
    isMock: true,
    _load() {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      // 首次进入：用种子数据初始化
      const seeded = (window.MockData.seed || []).map((s) => ({
        id: uuid(), tags: [], note: '', userLost: false, modifiedText: '2026-07-14 10:00',
        purposes: [], project: '', sizeText: humanSize(s.size), ...s,
      }));
      this._save(seeded);
      return seeded;
    },
    _save(arr) { try { localStorage.setItem(LS_KEY, JSON.stringify(arr)); } catch (e) {} },
    _loadProj() {
      try { const raw = localStorage.getItem(LS_PROJ); if (raw) return JSON.parse(raw) || {}; } catch (e) {}
      return {};
    },
    _saveProj(o) { try { localStorage.setItem(LS_PROJ, JSON.stringify(o)); } catch (e) {} },
    _loadTrash() {
      try { const raw = localStorage.getItem(LS_TRASH); if (raw) return JSON.parse(raw) || []; } catch (e) {}
      return [];
    },
    _saveTrash(arr) { try { localStorage.setItem(LS_TRASH, JSON.stringify(arr)); } catch (e) {} },

    async list() {
      return this._load().map((a) => ({ ...a, lost: !!a.userLost }));
    },
    async addFiles() {
      // 浏览器无法弹原生文件框，用随机样本模拟“挑选了几个文件”
      const pick = window.MockData.samples;
      const n = 1 + Math.floor(Math.random() * 2);
      return Array.from({ length: n }, () => pick[Math.floor(Math.random() * pick.length)]);
    },
    async addFolder() { return { __folder: '我的素材文件夹（模拟）' }; },
    async addAssets(items) {
      const arr = this._load();
      const created = (items || []).map((s) => ({
        id: uuid(), name: s.name, path: 'C:\\预览模式\\' + s.name, category: s.category,
        size: s.size, sizeText: humanSize(s.size), thumb: s.thumb || null, userLost: false,
        modifiedText: new Date().toLocaleString('zh-CN'), addedAt: Date.now(), tags: [], note: '',
        purposes: s.purposes || [], project: s.project || '',
      }));
      this._save(created.concat(arr));
      return { added: created, skipped: 0 };
    },
    async scan() {
      // 模拟扫描：批量加入 4~6 个样本
      const pick = window.MockData.samples;
      const n = 4 + Math.floor(Math.random() * 3);
      const items = Array.from({ length: n }, () => pick[Math.floor(Math.random() * pick.length)]);
      return this.addAssets(items);
    },
    async remove(id) {
      const arr = this._load();
      const a = arr.find((x) => x.id === id);
      if (!a) return false;
      this._save(arr.filter((x) => x.id !== id));
      const t = this._loadTrash();
      t.push({ ...a, removedAt: Date.now() });
      this._saveTrash(t);
      return true;
    },
    async update(id, patch) {
      const arr = this._load();
      const a = arr.find((x) => x.id === id);
      if (!a) return false;
      Object.assign(a, patch);
      this._save(arr);
      return true;
    },
    async setLost(id, val) {
      const arr = this._load();
      const a = arr.find((x) => x.id === id);
      if (!a) return false;
      a.userLost = !!val;
      this._save(arr);
      return true;
    },
    async deleteProject(name) {
      const arr = this._load();
      let n = 0;
      arr.forEach((a) => { if (a.project === name) { a.project = ''; n++; } });
      this._save(arr);
      const meta = this._loadProj();
      if (Object.prototype.hasOwnProperty.call(meta, name)) { delete meta[name]; this._saveProj(meta); }
      return n;
    },
    async listProjects() {
      const meta = this._loadProj();
      const set = new Set(Object.keys(meta));
      this._load().forEach((a) => { const nm = (a.project || '').trim(); if (nm) set.add(nm); });
      const list = [...set].map((name) => ({
        name,
        purposes: (meta[name] && meta[name].purposes) || [],
        createdAt: (meta[name] && meta[name].createdAt) || 0,
        count: this._load().filter((a) => (a.project || '') === name).length,
      }));
      list.sort((x, y) => {
        const mx = !!meta[x.name], my = !!meta[y.name];
        if (mx !== my) return mx ? -1 : 1;
        if (x.createdAt !== y.createdAt) return (y.createdAt || 0) - (x.createdAt || 0);
        return (y.count || 0) - (x.count || 0);
      });
      return list;
    },
    async createProject(name, purposes) {
      const nm = (name || '').trim();
      if (!nm) return { ok: false, error: 'empty' };
      const meta = this._loadProj();
      if (meta[nm]) return { ok: false, error: 'exists' };
      meta[nm] = { name: nm, purposes: (purposes || []).filter(Boolean), createdAt: Date.now() };
      this._saveProj(meta);
      return { ok: true, project: meta[nm] };
    },
    async updateProject(name, patch) {
      const nm = (name || '').trim();
      const meta = this._loadProj();
      const cur = meta[nm];
      if (!cur) return { ok: false, error: 'notfound' };
      let newName = (patch.name != null ? patch.name : nm).trim();
      if (newName !== nm) {
        if (meta[newName]) return { ok: false, error: 'exists' };
        meta[newName] = { ...cur, name: newName };
        delete meta[nm];
        const arr = this._load();
        arr.forEach((a) => { if (a.project === nm) a.project = newName; });
        this._save(arr);
      }
      if (patch.purposes) meta[newName].purposes = patch.purposes.filter(Boolean);
      this._saveProj(meta);
      return { ok: true, project: meta[newName] };
    },
    async batchUpdate(ids, patch) {
      const arr = this._load();
      const set = new Set(ids || []);
      arr.forEach((a) => {
        if (!set.has(a.id)) return;
        if (patch.tags) { const s = new Set(a.tags || []); patch.tags.forEach((t) => s.add(t)); a.tags = [...s]; }
        if (patch.purposes) { const s = new Set(a.purposes || []); patch.purposes.forEach((p) => s.add(p)); a.purposes = [...s]; }
        if (patch.project !== undefined) a.project = patch.project;
      });
      this._save(arr);
      return set.size;
    },
    async batchClearTags(ids) {
      const arr = this._load();
      const set = new Set(ids || []);
      let n = 0;
      arr.forEach((a) => {
        if (!set.has(a.id)) return;
        if (a.tags && a.tags.length) { a.tags = []; n++; }
      });
      if (n) this._save(arr);
      return n;
    },
    async batchRemove(ids) {
      const set = new Set(ids || []);
      const arr = this._load();
      const moved = arr.filter((a) => set.has(a.id));
      if (!moved.length) return 0;
      this._save(arr.filter((a) => !set.has(a.id)));
      const t = this._loadTrash();
      moved.forEach((a) => t.push({ ...a, removedAt: Date.now() }));
      this._saveTrash(t);
      return moved.length;
    },
    // ---------- 回收站（与真实后端保持一致的契约） ----------
    async trashList() {
      // 顺带做一次 TTL 自动清理，保证回收站不会无限膨胀
      const before = this._loadTrash();
      const ttl = 30 * 24 * 3600 * 1000;
      const now = Date.now();
      const alive = before.filter((x) => now - (x.removedAt || now) < ttl);
      if (alive.length !== before.length) this._saveTrash(alive);
      return alive.slice().sort((a, b) => (b.removedAt || 0) - (a.removedAt || 0)).map((x) => ({
        ...x, expiresAt: (x.removedAt || now) + ttl,
      }));
    },
    async trashRestore(id) {
      const t = this._loadTrash();
      const i = t.findIndex((x) => x.id === id);
      if (i < 0) return false;
      const item = t[i];
      delete item.removedAt; delete item.expiresAt;
      const arr = this._load();
      arr.unshift(item);
      this._save(arr);
      this._saveTrash(t.filter((x) => x.id !== id));
      return true;
    },
    async trashPurge(id) {
      const t = this._loadTrash();
      const after = t.filter((x) => x.id !== id);
      if (after.length === t.length) return false;
      this._saveTrash(after);
      return true;
    },
    async trashClear() {
      this._saveTrash([]);
      return true;
    },
    // ---------- 刷新状态：重新探测原文件存活性 + 清理回收站 ----------
    async refresh() {
      const arr = this._load();
      const lost = arr.filter((a) => a.userLost).length;
      // 预览模式没有真实文件系统，仅清理过期回收站并返回统计
      const ttl = 30 * 24 * 3600 * 1000;
      const now = Date.now();
      const t = this._loadTrash();
      const before = t.length;
      const alive = t.filter((x) => now - (x.removedAt || now) < ttl);
      const purged = before - alive.length;
      if (purged) this._saveTrash(alive);
      return { total: arr.length, changed: 0, newLost: 0, recovered: 0, purged, lost };
    },
    async findDuplicates() {
      const arr = this._load();
      const norm = (p) => (p || '').replace(/\\/g, '/').toLowerCase().trim();
      const groups = [];
      const used = new Set();
      const byPath = {};
      arr.forEach((a) => { const k = norm(a.path); (byPath[k] = byPath[k] || []).push(a); });
      Object.values(byPath).forEach((g) => {
        if (g.length > 1) { groups.push({ reason: 'same-path', items: g }); g.forEach((x) => used.add(x.id)); }
      });
      const bySizeName = {};
      arr.forEach((a) => {
        if (used.has(a.id)) return;
        const k = (a.size || 0) + '::' + (a.name || '').toLowerCase();
        (bySizeName[k] = bySizeName[k] || []).push(a);
      });
      Object.values(bySizeName).forEach((g) => { if (g.length > 1) groups.push({ reason: 'same-size-name', items: g }); });
      return groups;
    },
    async exportLib() {
      const payload = { app: '资产管家', version: 1, exportedAt: new Date().toISOString(), assets: this._load() };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = '资产库备份.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return '资产库备份.json';
    },
    // 报表导出：content 已由前端拼好（含 UTF-8 BOM），这里触发浏览器下载
    async exportCsv(content) {
      const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const name = '资产报表_' + new Date().toISOString().slice(0, 10) + '.csv';
      const a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return name;
    },
    importLib() {
      return new Promise((resolve) => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.json,application/json';
        inp.onchange = () => {
          const f = inp.files && inp.files[0];
          if (!f) return resolve(null);
          const r = new FileReader();
          r.onload = () => {
            try {
              const raw = JSON.parse(r.result);
              if (!raw || !Array.isArray(raw.assets)) return resolve(null);
              this._save(raw.assets);
              resolve(raw.assets.length);
            } catch (e) { resolve(null); }
          };
          r.readAsText(f);
        };
        inp.click();
      });
    },
    async locate() { return true; },
    async open() { return true; },
    async copyPath(p) { try { await navigator.clipboard.writeText(p || ''); return true; } catch (e) { return false; } },
    async appInfo() { return { version: '1.0.0（预览）', name: '资产管家' }; },
    thumbUrl(a) { return a.thumb || null; },
    mediaUrl(a) { return a.thumb || null; },
    // 浏览器预览：窗口控制无实际操作
    win: {
      minimize() {}, toggleMaximize() {}, close() {},
      isMaximized() { return Promise.resolve(false); },
      onMaximizedChange() {},
    },
  };

  // ---------- 对外导出 ----------
  const backend = hasBackend ? realBackend : mockBackend;
  window.AssetService = Object.assign(backend, { humanSize, uuid, isUnc, isPreview: !hasBackend });
})();
