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
    async locate(p) { return await window.api.locate(p); },
    async open(p) { return await window.api.open(p); },
    async copyPath(p) { return await window.api.copyPath(p); },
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
      const arr = this._load().filter((a) => a.id !== id);
      this._save(arr);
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
      return n;
    },
    async locate() { return true; },
    async open() { return true; },
    async copyPath(p) { try { await navigator.clipboard.writeText(p || ''); return true; } catch (e) { return false; } },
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
