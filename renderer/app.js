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
// 虚拟滚动参数：卡片固定高度，便于按行窗口化渲染
const VSCROLL = { CARD_H: 212, GAP: 18, OVERSCAN: 3, COL_MIN: 172 };
// 统计图表调色板（用途 / 项目维度多色区分；类型维度用 CAT 自带色）
const PALETTE = ['#2F5D50', '#1F9E8A', '#3A9E5F', '#C98A2B', '#D9654A', '#C0504D', '#4A6FA5', '#7A5CC0', '#8A63D2', '#B0852F', '#D2691E', '#8A8A93'];

createApp({
  data() {
    return {
      CAT, FILTERS,
      isPreview: svc.isPreview,
      aboutOpen: false,
      appName: '资产管家',
      appVersion: '1.0.0',
      assets: [],
      view: 'workbench',
      // 统计面板：维度（类型/用途/项目）与图表类型（饼图/柱状图）
      statDim: 'cat',
      statChart: 'pie',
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
      // —— 批量操作 ——
      selectedIds: [],      // 当前勾选的资产 id 列表
      batchTagText: '',     // 批量加标签输入框
      batchProjectSel: '',  // 批量加入项目下拉
      // —— 重复检测 ——
      dupOpen: false,       // 是否展开重复面板
      dupGroups: [],        // 重复分组结果
      // —— 库备份菜单 ——
      libMenuOpen: false,
      // —— 通用确认弹窗（替代原生 confirm） ——
      confirmOpen: false, confirmTitle: '', confirmMsg: '', confirmOkText: '确定', confirmCancelText: '取消', confirmDanger: false, _confirmCb: null,
      // —— 项目（含用途标签） ——
      projectsMeta: [],
      projModalOpen: false, projModalMode: 'create', projForm: { name: '', purposesText: '', origName: '' },
      projPurposeSel: [],
      projPending: null, // 创建项目后需回写的对象：{type:'asset',id} 或 {type:'batch'}
      // —— 标签云 / 建议 ——
      tagSel: [],
      batchProjOpen: false,
      batchTagSuggestOpen: false,
      // —— 回收站 ——
      trashItems: [],
      // —— 搜索：最近搜索 + 更强搜索 ——
      recentSearches: [],
      showRecents: false,
      // —— 虚拟滚动 ——
      vScrollTop: 0,
      vViewportH: 700,
      vColCount: 5,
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

    // 统计面板用：已打标签 / 已归类项目的资产数
    taggedCount() { return this.assets.filter((a) => (a.tags || []).length > 0).length; },
    projectedCount() { return this.assets.filter((a) => (a.project && a.project.trim())).length; },

    // 概览卡片（5 张）：总资产 / 总大小 / 失效 / 已打标签 / 已归类项目
    statCards() {
      const t = this.totalCount || 0;
      const pct = (n) => (t ? Math.round((n / t) * 100) : 0);
      return [
        { name: '总资产', num: t, pct: 100, color: 'var(--accent)' },
        { name: '总大小', num: this.totalSizeText, pct: 100, color: '#3A9E5F' },
        { name: '失效资产', num: this.lostCount, pct: pct(this.lostCount), color: '#E5484D' },
        { name: '已打标签', num: this.taggedCount, pct: pct(this.taggedCount), color: '#4A6FA5' },
        { name: '已归类项目', num: this.projectedCount, pct: pct(this.projectedCount), color: '#7A5CC0' },
      ];
    },
    // 按用途统计（默认项 ∪ 数据中实际出现的项）
    purposeStats() {
      const set = new Set(PURPOSE_DEFAULTS);
      this.assets.forEach((a) => (a.purposes || []).forEach((p) => set.add(p)));
      const list = [...set].map((p) => ({
        label: p, count: this.assets.filter((a) => (a.purposes || []).includes(p)).length,
      })).filter((x) => x.count > 0);
      const max = Math.max(1, ...list.map((x) => x.count));
      return list.map((x) => ({ ...x, pct: Math.round((x.count / max) * 100) }))
        .sort((a, b) => b.count - a.count);
    },
    // 按项目统计（复用 projects 聚合结果）
    projectStats() {
      const list = (this.projects || []).map((p) => ({ name: p.name, count: p.count }));
      const max = Math.max(1, ...list.map((x) => x.count));
      return list.map((x) => ({ ...x, pct: Math.round((x.count / max) * 100) }));
    },
    // 按类型统计（复用 dist，已含 label/hex/count/pct）
    catStats() { return this.dist; },

    // 当前选中维度的统计序列（统一结构：label/count/pct/h/color）
    activeStatData() {
      let raw;
      if (this.statDim === 'cat') raw = this.catStats.map((d) => ({ label: d.label, count: d.count, hex: d.hex }));
      else if (this.statDim === 'purpose') raw = this.purposeStats.map((p) => ({ label: p.label, count: p.count }));
      else raw = this.projectStats.map((p) => ({ label: p.name, count: p.count }));
      const total = raw.reduce((s, x) => s + x.count, 0) || 1;
      const max = Math.max(1, ...raw.map((x) => x.count));
      return raw.map((x, i) => ({
        label: x.label, count: x.count,
        pct: Math.round((x.count / total) * 100),
        h: Math.round((x.count / max) * 100),
        color: (this.statDim === 'cat' && x.hex) ? x.hex : PALETTE[i % PALETTE.length],
      }));
    },
    statTotal() { return this.activeStatData.reduce((s, x) => s + x.count, 0); },
    // 饼图（环形）分段：dash=弧长，offset=累计偏移；pieC 为周长常量
    pieC() { return 2 * Math.PI * 42; },
    pieSegments() {
      const data = this.activeStatData;
      const total = this.statTotal || 1;
      const C = this.pieC;
      let acc = 0;
      return data.map((d) => {
        const len = (d.count / total) * C;
        const seg = { ...d, dash: len, offset: acc };
        acc += len;
        return seg;
      });
    },

    // 项目维度（工作台聚合）：按 project 分组，未归类的单列
    // 以 projectsMeta（含用途标签）为基准，保证“刚创建、尚无资产”的项目也出现
    projects() {
      const meta = this.projectsMeta || [];
      const metaMap = {};
      meta.forEach((m) => { metaMap[m.name] = m; });
      const map = {};
      this.assets.forEach((a) => {
        const key = (a.project && a.project.trim()) ? a.project.trim() : '未归类';
        if (!map[key]) map[key] = { name: key, items: [], purposes: (metaMap[key] && metaMap[key].purposes) || [] };
        map[key].items.push(a);
      });
      // 纳入“刚创建、尚无资产”的项目
      meta.forEach((m) => { if (!map[m.name]) map[m.name] = { name: m.name, items: [], purposes: m.purposes || [] }; });
      let arr = Object.values(map);
      if (this.projPurposeSel.length) {
        arr = arr.filter((p) => (p.purposes || []).some((pp) => this.projPurposeSel.includes(pp)));
      }
      arr.sort((x, y) => {
        if (x.name === '未归类') return 1;
        if (y.name === '未归类') return -1;
        const mx = !!metaMap[x.name], my = !!metaMap[y.name];
        if (mx !== my) return mx ? -1 : 1; // 显式创建的项目靠前
        return y.items.length - x.items.length;
      });
      return arr.map((p) => {
        const items = p.items.slice().sort((a, b) => b.addedAt - a.addedAt);
        const cats = {};
        p.items.forEach((a) => { cats[a.category] = (cats[a.category] || 0) + 1; });
        return {
          name: p.name,
          count: p.items.length,
          purposes: p.purposes || [],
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
    // 项目中已存在的项目名（抽屉下拉 / 批量下拉用），并入 projectsMeta 中的项目
    allProjects() {
      const set = new Set();
      this.assets.forEach((a) => { if (a.project && a.project.trim()) set.add(a.project.trim()); });
      (this.projectsMeta || []).forEach((m) => set.add(m.name));
      return [...set];
    },
    // 所有已用的资产标签（含计数），用于“标签云”
    allAssetTags() {
      const m = new Map();
      this.assets.forEach((a) => (a.tags || []).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
      return [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((x, y) => y.count - x.count);
    },
    // 项目用途标签的可选项（默认值 ∪ 已有项目用途）
    projPurposeOptions() {
      const s = new Set(PURPOSE_DEFAULTS);
      (this.projectsMeta || []).forEach((m) => (m.purposes || []).forEach((p) => s.add(p)));
      return [...s];
    },
    // 抽屉内“标签”输入的推荐（排除当前已用的）
    assetTagSuggestions() {
      const cur = this.current ? (this.current.tags || []) : [];
      return this.allAssetTags.filter((x) => !cur.includes(x.tag)).slice(0, 12);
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
      if (this.tagSel.length) {
        list = list.filter((a) => (a.tags || []).some((t) => this.tagSel.includes(t)));
      }
      if (this.query) {
        // 更强搜索：按空格拆词，每个词在“名称/标签/用途/项目/路径/备注”任一字段命中，且所有词都必须命中（AND）
        const tokens = this.qTokens;
        if (tokens.length) {
          list = list.filter((a) => {
            const hay = [
              a.name, (a.tags || []).join(' '), (a.purposes || []).join(' '),
              a.project || '', a.path || '', a.note || '',
            ].join(' ').toLowerCase();
            return tokens.every((tk) => hay.includes(tk));
          });
        }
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
      if (this.tagSel.length) parts.push('标签·' + this.tagSel.join('/'));
      return parts.join(' · ');
    },

    // 搜索词（按空白拆词，去空），供 AND 匹配与高亮共用
    qTokens() {
      return (this.query || '').trim().toLowerCase().split(/\s+/).map((s) => s.trim()).filter(Boolean);
    },
    trashCount() { return (this.trashItems || []).length; },

    // ---------- 虚拟滚动：按固定行高做窗口化 ----------
    vRowCount() { return Math.ceil(this.libraryList.length / Math.max(1, this.vColCount)); },
    vTotalHeight() { return Math.max(0, this.vRowCount * (VSCROLL.CARD_H + VSCROLL.GAP)); },
    vStartRow() {
      const rowH = VSCROLL.CARD_H + VSCROLL.GAP;
      return Math.max(0, Math.floor(this.vScrollTop / rowH) - VSCROLL.OVERSCAN);
    },
    vEndRow() {
      const rowH = VSCROLL.CARD_H + VSCROLL.GAP;
      const n = Math.ceil(this.vViewportH / rowH) + VSCROLL.OVERSCAN * 2;
      return Math.min(this.vRowCount, this.vStartRow + n);
    },
    vOffsetY() { return this.vStartRow * (VSCROLL.CARD_H + VSCROLL.GAP); },
    vVisible() {
      const start = this.vStartRow * this.vColCount;
      const end = this.vEndRow * this.vColCount;
      return this.libraryList.slice(start, end);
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
    switchView(v) {
      this.view = v;
      if (v === 'trash') this.loadTrash();
      if (v === 'library') this.$nextTick(() => this.measure());
    },

    // ---------- 卡片交互：单击预览 / 双击打开 ----------
    onCardClick(a) { this.selectedId = a.id; this.openPreview(a); },
    onCardDblClick(a) { this.openFile(a); },

    // ---------- 键盘：空格快速预览 / Esc 关闭抽屉 / Alt+A 全选 ----------
    onKey(e) {
      const t = e.target;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (e.code === 'Escape') {
        // 优先关闭最上层弹层，最后关闭预览抽屉与右键菜单
        if (this.confirmOpen) { this.closeConfirm(); return; }
        if (this.projModalOpen) { this.closeProjModal(); return; }
        if (this.aboutOpen) { this.closeAbout(); return; }
        this.closePreview();
        this.closeCtx();
        return;
      }
      // Alt+A：在资产库一键全选当前筛选结果（再按一次取消全选）
      if (e.altKey && e.code === 'KeyA') {
        if (this.view === 'library' && !typing) {
          e.preventDefault();
          if (this.libraryList.length && this.selectedIds.length === this.libraryList.length) this.clearSelection();
          else this.selectAllFiltered();
        }
        return;
      }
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
      this.resetLibScroll();
    },
    clearPurpose() { this.purposeSel = []; this.resetLibScroll(); },
    openProject(name) { this.projectSel = name; this.filter = 'all'; this.purposeSel = []; this.view = 'library'; },
    clearProject() { this.projectSel = ''; },
    async deleteProject(name) {
      if (!name || name === '未归类') return;
      const count = this.assets.filter((a) => (a.project || '') === name).length;
      this.openConfirm({
        title: '删除项目', danger: true, okText: '删除',
        msg: `确定删除项目「${name}」吗？\n该项目下的 ${count} 项资产将变为「未归类」（不会删除原文件）。`,
        onOk: async () => {
          await svc.deleteProject(name);
          if (this.projectSel === name) this.clearProject();
          await this.refresh(); await this.refreshProjects();
          this.toast(`已删除项目「${name}」，${count} 项资产转为未归类`);
        },
      });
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
      if (this.current) {
        const f = this.assets.find((a) => a.id === this.current.id);
        if (f) this.current = f;
      }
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
      if (!a) return;
      const name = a.name;
      this.openConfirm({
        title: '移除资产', danger: true, okText: '移除',
        msg: `确定从资产库移除「${name}」吗？\n不会删除原文件，仅移出资产库。`,
        onOk: async () => {
          await svc.remove(a.id);
          if (this.current && this.current.id === a.id) this.closePreview();
          await this.refresh();
          this.toast('已移入回收站');
          if (this.view === 'trash') await this.loadTrash();
        },
      });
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
        // 走样式化“新建项目”弹窗，创建后自动回写到当前资产
        this.projPending = { type: 'asset', id: this.current.id };
        this.openCreateProject();
        return;
      }
      await svc.update(this.current.id, { project: v });
      this.current.project = v;
      await this.refresh(); await this.refreshProjects();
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

    // ---------- 批量操作 ----------
    isSelected(id) { return this.selectedIds.includes(id); },
    toggleSelect(a) {
      const i = this.selectedIds.indexOf(a.id);
      if (i >= 0) this.selectedIds.splice(i, 1);
      else this.selectedIds.push(a.id);
    },
    clearSelection() { this.selectedIds = []; },
    selectAllFiltered() { this.selectedIds = this.libraryList.map((a) => a.id); },
    async applyBatchTags() {
      const tags = this.batchTagText.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      if (!tags.length || !this.selectedIds.length) return;
      await svc.batchUpdate(this.selectedIds.slice(), { tags });
      this.batchTagText = '';
      await this.refresh();
      this.toast(`已为 ${this.selectedIds.length} 项添加标签`);
    },
    async applyBatchProject(e) {
      // 兼容旧调用：直接以 select 当前值加入（保留以防万一）
      let v = e && e.target ? e.target.value : this.batchProjectSel;
      this.batchProjectSel = '';
      if (!v || !this.selectedIds.length) return;
      await svc.batchUpdate(this.selectedIds.slice(), { project: v });
      await this.refresh(); await this.refreshProjects();
      this.toast(`已将 ${this.selectedIds.length} 项加入项目：${v}`);
    },
    toggleBatchProj() { this.batchProjOpen = !this.batchProjOpen; this.batchTagSuggestOpen = false; },
    async applyBatchProjectTo(name) {
      this.batchProjOpen = false;
      if (!name || !this.selectedIds.length) return;
      await svc.batchUpdate(this.selectedIds.slice(), { project: name });
      await this.refresh(); await this.refreshProjects();
      this.toast(`已将 ${this.selectedIds.length} 项加入项目：${name}`);
    },
    openBatchNewProject() {
      this.batchProjOpen = false;
      this.projPending = { type: 'batch' };
      this.openCreateProject();
    },
    async batchRemove() {
      if (!this.selectedIds.length) return;
      const n = this.selectedIds.length;
      this.openConfirm({
        title: '批量移除', danger: true, okText: '批量移除',
        msg: `确定批量移除选中的 ${n} 项吗？\n不会删除原文件，将移入回收站（30 天内可恢复）。`,
        onOk: async () => {
          await svc.batchRemove(this.selectedIds.slice());
          this.clearSelection();
          await this.refresh();
          this.toast(`已移入回收站 ${n} 项`);
          if (this.view === 'trash') await this.loadTrash();
        },
      });
    },
    async clearBatchTags() {
      if (!this.selectedIds.length) return;
      const n = this.selectedIds.length;
      this.openConfirm({
        title: '批量清除标签', danger: true, okText: '清除标签',
        msg: `确定清除选中的 ${n} 项资产上的全部标签吗？\n此操作不可撤销（原文件不受影响）。`,
        onOk: async () => {
          const cleared = await svc.batchClearTags(this.selectedIds.slice());
          await this.refresh();
          this.toast(`已清除 ${cleared} 项资产的标签`);
        },
      });
    },

    // ---------- 重复检测 ----------
    async runDup() {
      this.view = 'library';
      this.dupGroups = await svc.findDuplicates();
      this.dupOpen = true;
      if (this.dupGroups.length) this.toast(`发现 ${this.dupGroups.length} 组重复资产`);
      else this.toast('没有发现重复资产');
    },
    async keepFirst(g) {
      const rest = g.items.slice(1);
      if (!rest.length) return;
      this.openConfirm({
        title: '清理重复', danger: true, okText: '保留首个并移除',
        msg: `保留「${g.items[0].name}」，移除其余 ${rest.length} 个重复项？\n不会删除原文件。`,
        onOk: async () => {
          await svc.batchRemove(rest.map((x) => x.id));
          this.dupGroups = this.dupGroups.filter((x) => x !== g);
          await this.refresh();
          this.toast(`已移除 ${rest.length} 个重复项`);
        },
      });
    },
    // 一键保留所有重复组的首个，移除其余全部重复项（原文件不删）
    async keepFirstAll() {
      if (!this.dupGroups.length) return;
      const restIds = [];
      let groupCount = 0;
      this.dupGroups.forEach((g) => {
        if (g.items.length > 1) { groupCount++; restIds.push(...g.items.slice(1).map((x) => x.id)); }
      });
      if (!restIds.length) { this.toast('当前每组都只有 1 个，无需清理'); return; }
      this.openConfirm({
        title: '一键清理重复', danger: true, okText: '保留首个并移除',
        msg: `将保留 ${groupCount} 组的首个文件，移除其余共 ${restIds.length} 个重复项？\n不会删除原文件。`,
        onOk: async () => {
          await svc.batchRemove(restIds);
          this.dupGroups = [];
          await this.refresh();
          this.toast(`已移除 ${restIds.length} 个重复项`);
        },
      });
    },

    // ---------- 库导出 / 导入 ----------
    async exportLib() {
      try {
        const res = await svc.exportLib();
        if (res) this.toast('已导出库：' + (typeof res === 'string' ? res : '完成'));
      } catch (e) { this.showFatal(e); }
    },
    async importLib() {
      this.openConfirm({
        title: '导入库', danger: false, okText: '导入并覆盖',
        msg: '导入将覆盖当前资产库（原归类清空），确认继续？\n建议先导出一份备份。',
        onOk: async () => {
          try {
            const res = await svc.importLib();
            if (res == null) { this.toast('已取消导入'); return; }
            this.clearSelection();
            this.dupOpen = false; this.dupGroups = [];
            await this.refresh(); await this.refreshProjects();
            this.toast('已导入 ' + (typeof res === 'number' ? res : '?') + ' 项资产');
          } catch (e) { this.showFatal(e); }
        },
      });
    },

    // ---------- 通用确认弹窗（替代原生 confirm） ----------
    openConfirm(opts) {
      this.confirmTitle = opts.title || '请确认';
      this.confirmMsg = opts.msg || '';
      this.confirmOkText = opts.okText || '确定';
      this.confirmCancelText = opts.cancelText || '取消';
      this.confirmDanger = !!opts.danger;
      this._confirmCb = opts.onOk || null;
      this.confirmOpen = true;
    },
    closeConfirm() { this.confirmOpen = false; this._confirmCb = null; },
    openAbout() { this.aboutOpen = true; },
    closeAbout() { this.aboutOpen = false; },
    async confirmOk() {
      const cb = this._confirmCb;
      this.confirmOpen = false; this._confirmCb = null;
      if (cb) { try { await cb(); } catch (e) { this.showFatal(e); } }
    },

    // ---------- 项目（含用途标签） ----------
    async refreshProjects() {
      try { this.projectsMeta = await svc.listProjects(); } catch (e) {}
    },
    openCreateProject() {
      this.projModalMode = 'create';
      this.projForm = { name: '', purposesText: '', origName: '' };
      this.projPending = this.projPending || null;
      this.projModalOpen = true;
    },
    openEditProject(p) {
      this.projModalMode = 'edit';
      this.projForm = { name: p.name, purposesText: (p.purposes || []).join(', '), origName: p.name };
      this.projPending = null;
      this.projModalOpen = true;
    },
    parsePurposes(text) {
      return (text || '').split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    },
    addProjPurpose(pp) {
      const cur = this.parsePurposes(this.projForm.purposesText);
      if (cur.includes(pp)) return;
      this.projForm.purposesText = cur.concat(pp).join(', ');
    },
    async saveProject() {
      const name = (this.projForm.name || '').trim();
      if (!name) { this.toast('请填写项目名称'); return; }
      const purposes = this.parsePurposes(this.projForm.purposesText);
      try {
        if (this.projModalMode === 'create') {
          const r = await svc.createProject(name, purposes);
          if (!r.ok) { this.toast(r.error === 'exists' ? '已存在同名项目' : '创建失败'); return; }
          this.toast('已创建项目：' + name);
          const pending = this.projPending;
          this.projPending = null;
          if (pending) {
            if (pending.type === 'asset') { await svc.update(pending.id, { project: name }); }
            else if (pending.type === 'batch') { await svc.batchUpdate(this.selectedIds.slice(), { project: name }); }
          }
        } else {
          const r = await svc.updateProject(this.projForm.origName, { name, purposes });
          if (!r.ok) { this.toast(r.error === 'exists' ? '已存在同名项目' : '保存失败'); return; }
          this.toast('已保存项目设置');
        }
        await this.refresh(); await this.refreshProjects();
        this.projModalOpen = false;
      } catch (e) { this.showFatal(e); }
    },
    closeProjModal() { this.projModalOpen = false; this.projPending = null; },
    toggleProjPurpose(pp) {
      const i = this.projPurposeSel.indexOf(pp);
      if (i >= 0) this.projPurposeSel.splice(i, 1); else this.projPurposeSel.push(pp);
    },
    clearProjPurpose() { this.projPurposeSel = []; },
    projMetaCount(name) { const m = (this.projectsMeta || []).find((x) => x.name === name); return m ? m.count : ''; },

    // ---------- 标签云 / 建议 ----------
    toggleTag(t) {
      const i = this.tagSel.indexOf(t);
      if (i >= 0) this.tagSel.splice(i, 1); else this.tagSel.push(t);
      this.resetLibScroll();
    },
    clearTagSel() { this.tagSel = []; this.resetLibScroll(); },
    async addSuggestTag(t) {
      if (!this.current || (this.current.tags || []).includes(t)) return;
      const tags = (this.current.tags || []).concat(t);
      await svc.update(this.current.id, { tags });
      this.current.tags = tags;
      await this.refresh();
      this.toast('已加标签：' + t);
    },
    addBatchSuggestTag(t) {
      const cur = this.batchTagText.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      if (cur.includes(t)) return;
      this.batchTagText = cur.concat(t).join(', ');
    },

    // ---------- 错误提示 ----------
    showFatal(err) { this.fatal = '出错了：' + ((err && err.message) || String(err)); },

    // ---------- 刷新状态：重新探测原文件存活性 ----------
    async doRefresh() {
      try {
        const r = await svc.refresh();
        await this.refresh(); // 拉取最新 lost 状态
        const parts = [];
        if (r.newLost) parts.push(`${r.newLost} 个新失效`);
        if (r.recovered) parts.push(`${r.recovered} 个已恢复`);
        if (r.changed) parts.push(`${r.changed} 个信息有变动`);
        if (r.purged) parts.push(`回收站清理 ${r.purged} 项`);
        if (r.lost) parts.push(`当前 ${r.lost} 个失效`);
        let msg = `已刷新：共 ${r.total} 项`;
        if (parts.length) msg += '，' + parts.join('，');
        else msg += '，一切正常';
        this.toast(msg);
        if (this.view === 'trash') await this.loadTrash();
      } catch (e) { this.showFatal(e); }
    },

    // ---------- 报表导出（CSV） ----------
    async exportCsv() {
      if (!this.assets.length) { this.toast('还没有资产，无法导出'); return; }
      const cols = ['名称', '类型', '用途', '项目', '标签', '路径', '大小(字节)', '大小', '修改时间', '备注', '状态'];
      const rows = this.assets.map((a) => [
        a.name,
        (CAT[a.category] || CAT.other).label,
        (a.purposes || []).join('/'),
        a.project || '',
        (a.tags || []).join('/'),
        a.path || '',
        a.size || 0,
        svc.humanSize(a.size || 0),
        a.modifiedText || '',
        a.note || '',
        a.lost ? '已失效' : '正常',
      ]);
      // CSV 单元格转义：含逗号/引号/换行时用双引号包裹，内部引号翻倍
      const esc = (v) => {
        const s = (v == null) ? '' : String(v);
        return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      };
      // 前置 UTF-8 BOM，保证 Excel 正确识别中文
      const content = '﻿' + [cols, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
      try {
        const name = await svc.exportCsv(content);
        this.toast(name ? '已导出 CSV 报表' : '已取消导出');
      } catch (e) { this.toast('导出失败：' + ((e && e.message) || e)); }
    },

    // ---------- 回收站 ----------
    async loadTrash() {
      try { this.trashItems = await svc.trashList(); } catch (e) {}
    },
    fmtDate(ts) {
      if (!ts) return '';
      const d = new Date(ts);
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
    },
    async restoreTrash(t) {
      if (!t) return;
      const name = t.name;
      this.openConfirm({
        title: '恢复资产', danger: false, okText: '恢复',
        msg: `确定将「${name}」恢复到资产库吗？`,
        onOk: async () => {
          await svc.trashRestore(t.id);
          await this.loadTrash();
          await this.refresh();
          this.toast('已恢复到资产库');
        },
      });
    },
    async purgeTrash(t) {
      if (!t) return;
      const name = t.name;
      this.openConfirm({
        title: '彻底删除', danger: true, okText: '彻底删除',
        msg: `确定永久删除「${name}」吗？\n此操作不可恢复（原文件不受影响）。`,
        onOk: async () => {
          await svc.trashPurge(t.id);
          await this.loadTrash();
          this.toast('已永久删除');
        },
      });
    },
    async clearTrash() {
      if (!this.trashItems.length) return;
      this.openConfirm({
        title: '清空回收站', danger: true, okText: '清空',
        msg: `确定永久删除回收站中的全部 ${this.trashItems.length} 项资产吗？\n此操作不可恢复（原文件不受影响）。`,
        onOk: async () => {
          await svc.trashClear();
          await this.loadTrash();
          this.toast('回收站已清空');
        },
      });
    },

    // ---------- 虚拟滚动 ----------
    onLibScroll() {
      const el = this.$refs.libScroll;
      if (el) this.vScrollTop = el.scrollTop;
    },
    measure() {
      const el = this.$refs.libScroll;
      if (!el) return;
      const w = el.clientWidth - 64; // 减去左右内边距（32*2）
      const h = el.clientHeight || 700;
      const gap = VSCROLL.GAP;
      const cols = Math.max(1, Math.floor((w + gap) / (VSCROLL.COL_MIN + gap)));
      this.vColCount = cols;
      this.vViewportH = h;
    },
    resetLibScroll() {
      const el = this.$refs.libScroll;
      if (el) el.scrollTop = 0;
      this.vScrollTop = 0;
    },

    // ---------- 更强搜索：高亮 + 最近搜索 ----------
    hl(text) {
      const t = (text == null ? '' : String(text));
      const esc = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const tokens = this.qTokens;
      if (!tokens.length) return esc;
      const pat = tokens.map((tk) => tk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
      if (!pat) return esc;
      try {
        return esc.replace(new RegExp('(' + pat + ')', 'gi'), '<mark>$1</mark>');
      } catch (e) { return esc; }
    },
    onSearchFocus() { if (!this.query) this.showRecents = true; },
    onSearchBlur() { setTimeout(() => { this.showRecents = false; }, 150); },
    pickRecent(r) { this.query = r; this.showRecents = false; this.resetLibScroll(); },
    commitSearch() {
      const q = (this.query || '').trim();
      if (!q) return;
      const arr = this.recentSearches.filter((x) => x !== q);
      arr.unshift(q);
      this.recentSearches = arr.slice(0, 8);
      try { localStorage.setItem('asset-recent-searches', JSON.stringify(this.recentSearches)); } catch (e) {}
      this.showRecents = false;
    },
  },

  watch: {
    query() { this.resetLibScroll(); },
    filter() { this.resetLibScroll(); },
    sort() { this.resetLibScroll(); },
    projectSel() { this.resetLibScroll(); },
  },

  async mounted() {
    try {
      await this.refresh();
      await this.refreshProjects();
      if (this.lostCount) this.toast(`检测到 ${this.lostCount} 个失效资产，可在卡片上标记或移除`);
    } catch (err) { this.showFatal(err); }
    // 载入最近搜索 & 回收站计数（供导航角标显示）
    try { this.recentSearches = JSON.parse(localStorage.getItem('asset-recent-searches') || '[]') || []; } catch (e) {}
    try { await this.loadTrash(); } catch (e) {}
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
    window.addEventListener('resize', () => { if (this.view === 'library') this.measure(); });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.add-wrap')) this.addMenuOpen = false;
      if (!e.target.closest('.lib-wrap')) this.libMenuOpen = false;
      if (!e.target.closest('.ctx-menu')) this.closeCtx();
      if (!e.target.closest('.batch-proj-wrap')) this.batchProjOpen = false;
      if (!e.target.closest('.tag-suggest-wrap')) this.batchTagSuggestOpen = false;
    });
    // 应用信息（关于页）：从后端取版本号 / 名称，取不到则沿用默认值
    try {
      const info = await svc.appInfo();
      if (info && info.name) this.appName = info.name;
      if (info && info.version) this.appVersion = info.version;
    } catch (e) {}
  },
}).mount('#app');
