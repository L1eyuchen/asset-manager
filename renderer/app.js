// ===================== 资产管家 · Vue 前端 =====================
// 本文件是“前端界面层”，只负责展示与交互。
// 所有数据的获取/保存都通过 AssetService（数据服务层）完成，
// 本文件不出现任何 window.api 调用 —— 这就是前后端分离。
const { createApp } = Vue;
const svc = window.AssetService;

// 分类元信息（颜色 / 中文名 / 角标）—— 与 main.js 的 EXT_MAP/CAT_LABEL 保持一致
const CAT = {
  image:   { label: '图片',   hex: '#1F9E8A', tile: 'IMG' },
  audio:   { label: '音频',   hex: '#C98A2B', tile: '♪' },
  video:   { label: '视频',   hex: '#D9654A', tile: '▶' },
  pdf:     { label: 'PDF',    hex: '#C0504D', tile: 'PDF' },
  excel:   { label: '表格',   hex: '#3A9E5F', tile: 'XLS' },
  doc:     { label: '文档',   hex: '#4A6FA5', tile: 'DOC' },
  md:      { label: 'MD文档', hex: '#7A5CC0', tile: 'MD' },
  ppt:     { label: '演示',   hex: '#8A63D2', tile: 'PPT' },
  archive: { label: '压缩包', hex: '#B0852F', tile: 'ZIP' },
  design:  { label: '设计',   hex: '#D2691E', tile: 'PSD' },
  other:   { label: '其他',   hex: '#8A8A93', tile: 'FILE' },
};
// 文件种类筛选栏（自动维度）
const FILTERS = [
  { key: 'all', label: '全部' }, { key: 'image', label: '图片' }, { key: 'video', label: '视频' },
  { key: 'audio', label: '音频' }, { key: 'doc', label: '文档' }, { key: 'md', label: 'MD' }, { key: 'ppt', label: '演示' },
  { key: 'excel', label: '表格' }, { key: 'pdf', label: 'PDF' }, { key: 'archive', label: '压缩包' },
  { key: 'design', label: '设计' }, { key: 'other', label: '其他' },
];
// 所有已知种类（用于统计/分布）
const ALL_CATS = ['image', 'video', 'audio', 'doc', 'md', 'ppt', 'excel', 'pdf', 'archive', 'design', 'other'];
// 用途默认值（手动维度，用户也可自定义）
const PURPOSE_DEFAULTS = ['工作', '个人', '学习'];

createApp({
  data() {
    return {
      CAT, FILTERS,
      isPreview: svc.isPreview,
      assets: [],
      view: 'workbench',
      filter: 'all',            // 文件种类筛选（自动维度）
      purposeSel: [],           // 用途筛选（手动维度），多选
      projectSel: '',           // 项目筛选（手动维度），单选
      query: '',
      sort: 'recent',
      current: null,            // 当前预览的资产
      selectedId: null,         // 当前选中的资产（用于空格预览）
      addMenuOpen: false,
      dragging: false,
      dragDepth: 0,
      ctx: { open: false, x: 0, y: 0, asset: null }, // 右键菜单
      toastMsg: '',
      toastTimer: null,
      fatal: '',
      theme: 'light',
      themeOptions: [
        { key: 'light', label: '浅色' },
        { key: 'dark', label: '深色' },
        { key: 'auto', label: '自动' },
      ],
      season: 'classic',
      seasonOptions: [
        { key: 'classic', label: '经典' },
        { key: 'spring', label: '春' },
        { key: 'summer', label: '夏' },
        { key: 'autumn', label: '秋' },
        { key: 'winter', label: '冬' },
      ],
      winMaximized: false, // 无边框窗口是否处于最大化
    };
  },

  computed: {
    greeting() {
      const h = new Date().getHours();
      const g = h < 6 ? '夜深了' : h < 12 ? '早上好' : h < 18 ? '下午好' : '晚上好';
      return `${g}，这是你的资产概览`;
    },
    todayText() {
      return new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' });
    },
    totalCount() { return this.assets.length; },
    totalSizeText() { return svc.humanSize(this.assets.reduce((s, a) => s + (a.size || 0), 0)); },
    selected() { return this.assets.find((a) => a.id === this.selectedId) || null; },
    lostCount() { return this.assets.filter((a) => a.lost).length; },

    // 自动维度：分类统计
    stats() {
      const counts = {}; ALL_CATS.forEach((c) => (counts[c] = 0));
      this.assets.forEach((a) => { if (counts[a.category] !== undefined) counts[a.category]++; });
      const max = Math.max(1, ...ALL_CATS.map((c) => counts[c]));
      return ALL_CATS.filter((c) => counts[c] > 0).map((c) => ({
        key: c, label: CAT[c].label, hex: CAT[c].hex,
        count: counts[c], pct: Math.round((counts[c] / max) * 100),
      }));
    },
    dist() {
      const dc = {}; ALL_CATS.forEach((c) => (dc[c] = 0));
      this.assets.forEach((a) => { dc[a.category] = (dc[a.category] || 0) + 1; });
      const total = Math.max(1, this.assets.length);
      return ALL_CATS.filter((c) => dc[c] > 0).map((c) => ({
        key: c, label: CAT[c].label, hex: CAT[c].hex, count: dc[c], pct: (dc[c] / total) * 100,
      }));
    },

    // 项目维度（工作台聚合）：按 project 分组，未归类的单列
    projects() {
      const map = {};
      this.assets.forEach((a) => {
        const key = (a.project && a.project.trim()) ? a.project.trim() : '未归类';
        if (!map[key]) map[key] = { name: key, items: [] };
        map[key].items.push(a);
      });
      return Object.values(map)
        .sort((x, y) => {
          if (x.name === '未归类') return 1;
          if (y.name === '未归类') return -1;
          return y.items.length - x.items.length;
        })
        .map((p) => {
          const items = p.items.slice().sort((a, b) => b.addedAt - a.addedAt);
          const cats = {};
          p.items.forEach((a) => { cats[a.category] = (cats[a.category] || 0) + 1; });
          return {
            name: p.name,
            count: p.items.length,
            recent: items.slice(0, 4),
            breakdown: Object.keys(cats).map((c) => ({ cat: c, n: cats[c], hex: (CAT[c] || CAT.other).hex })),
            lost: p.items.filter((a) => a.lost).length,
          };
        });
    },

    // 用途筛选 chips（默认项 + 数据中实际出现的自定义项）
    purposeChips() {
      const set = new Set(PURPOSE_DEFAULTS);
      this.assets.forEach((a) => (a.purposes || []).forEach((p) => set.add(p)));
      return [...set];
    },
    // 项目中已存在的项目名（抽屉下拉用）
    allProjects() {
      const set = new Set();
      this.assets.forEach((a) => { if (a.project && a.project.trim()) set.add(a.project.trim()); });
      return [...set];
    },

    recent() {
      return [...this.assets].sort((a, b) => b.addedAt - a.addedAt).slice(0, 8);
    },

    // 资产库最终列表：搜索 ∩ 文件种类 ∩ 项目 ∩ 用途（交叉生效）
    libraryList() {
      let list = this.assets.slice();
      if (this.filter !== 'all') list = list.filter((a) => a.category === this.filter);
      if (this.projectSel) {
        const key = this.projectSel === '未归类' ? '' : this.projectSel;
        list = list.filter((a) => (a.project || '') === key);
      }
      if (this.purposeSel.length) {
        list = list.filter((a) => (a.purposes || []).some((p) => this.purposeSel.includes(p)));
      }
      if (this.query) {
        const q = this.query.toLowerCase();
        list = list.filter((a) =>
          a.name.toLowerCase().includes(q) ||
          (a.tags || []).join(',').toLowerCase().includes(q) ||
          (a.purposes || []).join(',').toLowerCase().includes(q) ||
          (a.project || '').toLowerCase().includes(q) ||
          (a.path || '').toLowerCase().includes(q) ||
          (a.note || '').toLowerCase().includes(q)
        );
      }
      const s = this.sort;
      list.sort((a, b) => {
        if (s === 'name') return a.name.localeCompare(b.name, 'zh');
        if (s === 'size') return (b.size || 0) - (a.size || 0);
        if (s === 'type') return a.category.localeCompare(b.category) || a.name.localeCompare(b.name, 'zh');
        return b.addedAt - a.addedAt;
      });
      return list;
    },
    libCountText() {
      const parts = [`共 ${this.libraryList.length} 项`];
      if (this.filter !== 'all') parts.push(CAT[this.filter].label);
      if (this.projectSel) parts.push('项目·' + this.projectSel);
      if (this.purposeSel.length) parts.push('用途·' + this.purposeSel.join('/'));
      return parts.join(' · ');
    },
  },

  methods: {
    // ---------- 通用 ----------
    projectKey(a) { return (a.project && a.project.trim()) ? a.project.trim() : '未归类'; },
    sizeText(a) { return a.sizeText || svc.humanSize(a.size); },
    thumbUrl(a) { return svc.thumbUrl(a); },
    hasThumb(a) { return !!svc.thumbUrl(a) && !a.__thumbErr && !a.lost; },
    onThumbErr(a) { a.__thumbErr = true; },
    tileHex(a) { return (CAT[a.category] || CAT.other).hex; },
    toast(msg) {
      this.toastMsg = msg;
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => (this.toastMsg = ''), 2400);
    },

    // ---------- 主题切换 ----------
    applyTheme(t) { document.documentElement.setAttribute('data-theme', t); },
    setTheme(t) {
      this.theme = t;
      try { localStorage.setItem('asset-theme', t); } catch (e) {}
      this.applyTheme(t);
    },

    // ---------- 季节主题色切换 ----------
    applySeason(s) { document.documentElement.setAttribute('data-season', s); },
    setSeason(s) {
      this.season = s;
      try { localStorage.setItem('asset-season', s); } catch (e) {}
      this.applySeason(s);
    },

    // ---------- 无边框窗口控制 ----------
    onMaximizedChange(v) {
      this.winMaximized = !!v;
      document.documentElement.setAttribute('data-maximized', this.winMaximized ? 'true' : 'false');
    },
    winMinimize() { if (svc.win) svc.win.minimize(); },
    winToggleMax() { if (svc.win) svc.win.toggleMaximize(); },
    winClose() { if (svc.win) svc.win.close(); },

    // ---------- 视图 ----------
    switchView(v) { this.view = v; },

    // ---------- 卡片交互：单击预览 / 双击打开 ----------
    onCardClick(a) { this.selectedId = a.id; this.openPreview(a); },
    onCardDblClick(a) { this.openFile(a); },

    // ---------- 键盘：空格快速预览（仿 QuickLook） ----------
    onKey(e) {
      const t = e.target;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (e.code === 'Escape') { this.closePreview(); this.closeCtx(); return; }
      if (e.code === 'Space' && !typing) {
        e.preventDefault();
        if (this.current) this.closePreview();
        else if (this.selected) this.openPreview(this.selected);
      }
    },

    // ---------- 筛选：用途 / 项目 ----------
    togglePurpose(p) {
      const i = this.purposeSel.indexOf(p);
      if (i >= 0) this.purposeSel.splice(i, 1); else this.purposeSel.push(p);
    },
    clearPurpose() { this.purposeSel = []; },
    openProject(name) { this.projectSel = name; this.filter = 'all'; this.purposeSel = []; this.view = 'library'; },
    clearProject() { this.projectSel = ''; },
    async deleteProject(name) {
      if (!name || name === '未归类') return;
      const count = this.assets.filter((a) => (a.project || '') === name).length;
      if (!confirm(`确定删除项目「${name}」吗？\n该项目下的 ${count} 项资产将变为「未归类」（不会删除原文件）。`)) return;
      await svc.deleteProject(name);
      if (this.projectSel === name) this.clearProject();
      await this.refresh();
      this.toast(`已删除项目「${name}」，${count} 项资产转为未归类`);
    },

    // ---------- 右键菜单（精简五项） ----------
    openCtx(a, ev) {
      ev.preventDefault();
      this.selectedId = a.id;
      this.ctx = { open: true, x: ev.clientX, y: ev.clientY, asset: a };
    },
    closeCtx() { this.ctx.open = false; },
    ctxPreview() { const a = this.ctx.asset; this.closeCtx(); if (a) this.openPreview(a); },
    ctxLocate() { const a = this.ctx.asset; this.closeCtx(); if (a) this.locate(a); },
    ctxTag() {
      const a = this.ctx.asset; this.closeCtx();
      if (a) { this.openPreview(a); this.$nextTick(() => { const el = this.$refs.tagInput; if (el) el.focus(); }); }
    },
    ctxJoinProject() {
      const a = this.ctx.asset; this.closeCtx();
      if (a) { this.openPreview(a); this.$nextTick(() => { const el = this.$refs.projectSelect; if (el) el.focus(); }); }
    },
    async ctxToggleLost() {
      const a = this.ctx.asset; this.closeCtx();
      if (!a) return;
      await svc.setLost(a.id, !a.userLost);
      await this.refresh();
      this.toast(a.lost ? '已标记为失效' : '已恢复为有效');
    },
    async toggleLostCurrent() {
      if (!this.current) return;
      const id = this.current.id;
      await svc.setLost(id, !this.current.userLost);
      await this.refresh();
      this.current = this.assets.find((a) => a.id === id) || null;
      this.toast(this.current && this.current.lost ? '已标记为失效' : '已恢复为有效');
    },

    // ---------- 收录 ----------
    async doAdd(act) {
      this.addMenuOpen = false;
      try {
        if (act === 'files') {
          const paths = await svc.addFiles();
          if (paths && paths.length) {
            const r = await svc.addAssets(paths);
            await this.refresh();
            this.toast(`已收录 ${r.added.length} 个文件${r.skipped ? `，跳过 ${r.skipped} 个网络路径` : ''}`);
          }
        } else if (act === 'folder') {
          const dir = await svc.addFolder();
          if (dir && !dir.__folder) {
            this.toast('正在扫描文件夹…');
            const r = await svc.scan(dir);
            await this.refresh();
            this.toast(`扫描完成，新增 ${r.added.length} 个文件${r.skipped ? `，跳过 ${r.skipped} 个网络路径` : ''}`);
          } else if (dir && dir.__folder) {
            const r = await svc.scan(dir.__folder);
            await this.refresh();
            this.toast(`模拟扫描，新增 ${r.added.length} 个文件`);
          }
        } else if (act === 'drag') {
          this.toast('把文件直接拖进窗口即可收录');
        }
      } catch (err) { this.showFatal(err); }
    },

    async refresh() {
      this.assets = await svc.list();
    },

    // ---------- 预览抽屉 ----------
    openPreview(a) { this.current = a; },
    closePreview() { this.current = null; },
    stageType(a) {
      if (!a) return 'doc';
      if (['image', 'video', 'audio'].includes(a.category)) return a.category;
      return 'doc';
    },
    mediaUrl(a) { return svc.mediaUrl(a); },
    docIcon(a) {
      if (!a) return '<svg class="ico"><use href="#i-doc"/></svg>';
      if (a.category === 'pdf') return '<svg class="ico"><use href="#i-book"/></svg>';
      if (a.category === 'excel') return '<svg class="ico"><use href="#i-table"/></svg>';
      if (a.category === 'md') return '<svg class="ico"><use href="#i-note"/></svg>';
      return '<svg class="ico"><use href="#i-doc"/></svg>';
    },
    stageIcon(a) {
      const t = this.stageType(a);
      if (t === 'video') return '<svg class="ico"><use href="#i-film"/></svg>';
      if (t === 'audio') return '<svg class="ico"><use href="#i-music"/></svg>';
      return this.docIcon(a);
    },

    async locate(a) {
      await svc.locate(a.path);
      this.toast(svc.isPreview ? '预览模式：此处会跳到文件所在文件夹' : '已在文件夹中定位');
    },
    async openFile(a) {
      await svc.open(a.path);
      if (svc.isPreview) this.toast('预览模式：此处会用默认程序打开文件');
    },
    async copyPath(a) {
      const ok = await svc.copyPath(a.path);
      this.toast(ok ? '路径已复制到剪贴板' : '复制失败');
    },
    async remove(a) {
      if (!confirm('确定从资产库中移除该项？（不会删除原文件）')) return;
      await svc.remove(a.id);
      if (this.current && this.current.id === a.id) this.closePreview();
      await this.refresh();
      this.toast('已移除');
    },
    async saveTags(e) {
      if (!this.current) return;
      const tags = e.target.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      await svc.update(this.current.id, { tags });
      this.current.tags = tags;
      this.toast('标签已保存');
    },
    async savePurposes(e) {
      if (!this.current) return;
      const purposes = e.target.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      await svc.update(this.current.id, { purposes });
      this.current.purposes = purposes;
      this.toast('用途标签已保存');
    },
    async onProjectChange(e) {
      if (!this.current) return;
      let v = e.target.value;
      if (v === '__new__') {
        v = (window.prompt ? prompt('输入新项目名称：') : '') || '';
        v = v.trim();
        if (!v) return; // 取消则保持原状
      }
      await svc.update(this.current.id, { project: v });
      this.current.project = v;
      await this.refresh();
      this.toast(v ? ('已加入项目：' + v) : '已移出项目');
    },
    async saveNote(e) {
      if (!this.current) return;
      await svc.update(this.current.id, { note: e.target.value });
      this.current.note = e.target.value;
      this.toast('备注已保存');
    },

    // ---------- 拖拽收录 ----------
    onDragEnter(e) {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault(); this.dragDepth++; this.dragging = true;
    },
    onDragOver(e) { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); },
    onDragLeave() { this.dragDepth--; if (this.dragDepth <= 0) { this.dragDepth = 0; this.dragging = false; } },
    async onDrop(e) {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault(); this.dragDepth = 0; this.dragging = false;
      const paths = [...e.dataTransfer.files].map((f) => f.path).filter(Boolean);
      if (paths.length) {
        const r = await svc.addAssets(paths);
        await this.refresh();
        this.toast(`已收录 ${r.added.length} 个文件${r.skipped ? `，跳过 ${r.skipped} 个网络路径` : ''}`);
      } else if (svc.isPreview) {
        const r = await svc.scan('我的素材文件夹（模拟）');
        await this.refresh();
        this.toast(`预览模式：模拟收录 ${r.added.length} 个文件`);
      }
    },

    // ---------- 错误提示 ----------
    showFatal(err) { this.fatal = '出错了：' + ((err && err.message) || String(err)); },
  },

  async mounted() {
    try {
      await this.refresh();
      if (this.lostCount) this.toast(`检测到 ${this.lostCount} 个失效资产，可在卡片上标记或移除`);
    } catch (err) { this.showFatal(err); }
    let saved = 'light';
    try { saved = localStorage.getItem('asset-theme') || 'light'; } catch (e) {}
    if (!['light', 'dark', 'auto'].includes(saved)) saved = 'light';
    this.theme = saved;
    this.applyTheme(saved);
    let savedSeason = 'classic';
    try { savedSeason = localStorage.getItem('asset-season') || 'classic'; } catch (e) {}
    if (!['classic', 'spring', 'summer', 'autumn', 'winter'].includes(savedSeason)) savedSeason = 'classic';
    this.season = savedSeason;
    this.applySeason(savedSeason);
    // 无边框窗口：初始化最大化状态并监听变化（浏览器预览下 svc.win 为无操作桩）
    if (svc.win) {
      try {
        const m = await svc.win.isMaximized();
        this.onMaximizedChange(m);
        svc.win.onMaximizedChange((v) => this.onMaximizedChange(v));
      } catch (e) {}
    }
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('error', (e) => this.showFatal(e.message || e.error));
    window.addEventListener('unhandledrejection', (e) => this.showFatal((e.reason && e.reason.message) || e.reason));
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.add-wrap')) this.addMenuOpen = false;
      if (!e.target.closest('.ctx-menu')) this.closeCtx();
    });
  },
}).mount('#app');
