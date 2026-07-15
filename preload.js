const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // 收录
  addFiles: () => ipcRenderer.invoke('dialog:addFiles'),
  addFolder: () => ipcRenderer.invoke('dialog:addFolder'),
  listAssets: () => ipcRenderer.invoke('assets:list'),
  addAssets: (paths) => ipcRenderer.invoke('assets:add', paths),
  scan: (dir) => ipcRenderer.invoke('assets:scan', dir),
  // 管理
  remove: (id) => ipcRenderer.invoke('assets:remove', id),
  update: (id, patch) => ipcRenderer.invoke('assets:update', id, patch),
  setLost: (id, val) => ipcRenderer.invoke('assets:setLost', id, val),
  deleteProject: (name) => ipcRenderer.invoke('assets:deleteProject', name),
  // 回收站
  trashList: () => ipcRenderer.invoke('trash:list'),
  trashRestore: (id) => ipcRenderer.invoke('trash:restore', id),
  trashPurge: (id) => ipcRenderer.invoke('trash:purge', id),
  trashClear: () => ipcRenderer.invoke('trash:clear'),
  // 刷新状态（重新检测失效 / 更新元数据）
  refresh: () => ipcRenderer.invoke('assets:refresh'),
  // 项目元信息（含用途标签）
  listProjects: () => ipcRenderer.invoke('project:list'),
  createProject: (name, purposes) => ipcRenderer.invoke('project:create', name, purposes),
  updateProject: (name, patch) => ipcRenderer.invoke('project:update', name, patch),
  // 批量 / 查重 / 库备份
  batchUpdate: (ids, patch) => ipcRenderer.invoke('assets:batchUpdate', ids, patch),
  batchClearTags: (ids) => ipcRenderer.invoke('assets:batchClearTags', ids),
  batchRemove: (ids) => ipcRenderer.invoke('assets:batchRemove', ids),
  findDuplicates: () => ipcRenderer.invoke('assets:findDuplicates'),
  exportLib: () => ipcRenderer.invoke('lib:export'),
  importLib: () => ipcRenderer.invoke('lib:import'),
  exportCsv: (content) => ipcRenderer.invoke('report:exportCsv', content),
  // 文件操作
  locate: (p) => ipcRenderer.invoke('file:locate', p),
  open: (p) => ipcRenderer.invoke('file:open', p),
  copyPath: (p) => ipcRenderer.invoke('copy-path', p),
  // 应用信息（关于页）
  appInfo: () => ipcRenderer.invoke('app:info'),
  // 自定义窗口控制（无边框窗口）
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close'),
    isMaximized: () => ipcRenderer.invoke('win:is-maximized'),
    onMaximizedChange: (cb) => ipcRenderer.on('win:maximized-change', (_e, v) => cb(v)),
  },
});
