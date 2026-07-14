// ===================== 预览用模拟数据 =====================
// 仅在“浏览器预览模式”下使用。打包成桌面程序后，数据来自真实文件系统，
// 不会用到这里的任何内容。这样前端界面在没有后端时也能完整演示。
(function () {
  // 生成一张内联 SVG 缩略图（data URI），让预览模式下的图片卡片看起来真实、且完全离线
  function svgThumb(text, c1, c2) {
    const svg =
      `<svg xmlns='http://www.w3.org/2000/svg' width='420' height='420'>` +
      `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>` +
      `<stop offset='0' stop-color='${c1}'/><stop offset='1' stop-color='${c2}'/></linearGradient></defs>` +
      `<rect width='420' height='420' fill='url(#g)'/>` +
      `<text x='210' y='230' font-family='Segoe UI, sans-serif' font-size='46' fill='rgba(255,255,255,.9)' ` +
      `text-anchor='middle' font-weight='600'>${text}</text></svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  const now = Date.now();
  const day = 86400000;

  // 每条数据结构与真实后端返回完全一致，保证前端代码通用
  window.MockData = {
    seed: [
      // —— 项目：年度汇报 ——
      { name: '产品发布会主视觉.png', path: 'D:\\设计\\2026\\发布会\\主视觉.png', category: 'image',
        size: 3820000, thumb: svgThumb('主视觉', '#5B8CFF', '#3651D6'), addedAt: now - 0.2 * day,
        project: '年度汇报', purposes: ['工作'] },
      // 重复示例：同一份图的另一份副本（路径不同，但文件名与大小相同，用于演示“查重”）
      { name: '产品发布会主视觉.png', path: 'D:\\设计\\2026\\发布会\\备份\\主视觉.png', category: 'image',
        size: 3820000, thumb: svgThumb('主视觉', '#5B8CFF', '#3651D6'), addedAt: now - 0.15 * day,
        project: '年度汇报', purposes: ['工作'] },
      { name: '新品发布会_终稿.pptx', path: 'D:\\汇报\\发布会_终稿.pptx', category: 'ppt',
        size: 8400000, addedAt: now - 0.3 * day, project: '年度汇报', purposes: ['工作'] },
      { name: '品牌宣传片_成片.mp4', path: 'E:\\视频素材\\品牌片\\成片_v3.mp4', category: 'video',
        size: 486000000, thumb: svgThumb('▶', '#E8795C', '#D9654A'), addedAt: now - 0.5 * day,
        project: '年度汇报', purposes: ['工作'] },
      { name: '2026年度预算表.xlsx', path: 'D:\\财务\\2026\\年度预算.xlsx', category: 'excel',
        size: 284000, addedAt: now - 1.2 * day, project: '年度汇报', purposes: ['工作'] },
      { name: '项目周报_第28周.docx', path: 'D:\\工作\\周报\\第28周.docx', category: 'doc',
        size: 96000, addedAt: now - 2.4 * day, project: '年度汇报', purposes: ['工作'] },
      { name: '需求规格_README.md', path: 'D:\\工作\\需求\\README.md', category: 'md',
        size: 12800, addedAt: now - 1.6 * day, project: '年度汇报', purposes: ['工作'] },
      // —— 项目：设计素材 ——
      { name: '设计规范手册.pdf', path: 'D:\\设计\\规范\\手册.pdf', category: 'pdf',
        size: 5400000, addedAt: now - 6 * day, project: '设计素材', purposes: ['工作'] },
      { name: 'LOGO矢量源文件.svg', path: 'D:\\设计\\品牌\\logo.svg', category: 'image',
        size: 42000, thumb: svgThumb('LOGO', '#4A6FA5', '#2F4E7D'), addedAt: now - 7 * day,
        project: '设计素材', purposes: ['工作'] },
      { name: '品牌视觉源文件.psd', path: 'D:\\设计\\品牌\\主视觉.psd', category: 'design',
        size: 64000000, thumb: svgThumb('PSD', '#E8795C', '#C0504D'), addedAt: now - 7.5 * day,
        project: '设计素材', purposes: ['工作'] },
      // —— 项目：家庭相册 ——
      { name: '摄影作品_晨雾.jpg', path: 'F:\\照片\\风光\\晨雾.jpg', category: 'image',
        size: 8600000, thumb: svgThumb('晨雾', '#1F9E8A', '#0E7C6B'), addedAt: now - 3 * day,
        project: '家庭相册', purposes: ['个人'] },
      // —— 未归类（仅打用途标签）——
      { name: '合作协议_终版.pdf', path: 'D:\\合同\\合作协议_终版.pdf', category: 'pdf',
        size: 1240000, addedAt: now - 2 * day, purposes: ['工作'] },
      { name: '客户名单.xlsx', path: 'D:\\销售\\客户名单.xlsx', category: 'excel',
        size: 156000, addedAt: now - 5 * day, purposes: ['工作'] },
      { name: '背景音乐_轻快.mp3', path: 'E:\\音乐库\\bgm\\轻快.mp3', category: 'audio',
        size: 6400000, addedAt: now - 1 * day, purposes: ['个人'] },
      { name: '教程录屏_剪辑技巧.mp4', path: 'E:\\录屏\\剪辑技巧.mp4', category: 'video',
        size: 723000000, thumb: svgThumb('▶', '#C98A2B', '#A66F1E'), addedAt: now - 3.5 * day,
        purposes: ['学习'] },
      { name: '播客访谈_第12期.wav', path: 'E:\\播客\\第12期.wav', category: 'audio',
        size: 92000000, addedAt: now - 4 * day, purposes: ['个人'] },
      { name: '项目素材打包.zip', path: 'D:\\归档\\项目素材.zip', category: 'archive',
        size: 2300000, addedAt: now - 9 * day, purposes: ['工作'] },
      // 失效示例：原文件已被移动/删除（预览模式用 userLost 标记，真实程序由系统自动检测）
      { name: '旧项目_备份归档.zip', path: 'C:\\旧电脑\\备份归档.zip', category: 'archive',
        size: 2300000, userLost: true, addedAt: now - 10 * day, project: '年度汇报', purposes: ['工作'] },
    ],
    // 模拟“新收录”时随机生成的候选文件
    samples: [
      { name: '新导入_海报草稿.png', category: 'image', size: 2100000, thumb: svgThumb('草稿', '#8A63D2', '#6A45B0') },
      { name: '新导入_采访录音.m4a', category: 'audio', size: 18000000 },
      { name: '新导入_季度总结.docx', category: 'doc', size: 120000 },
      { name: '新导入_数据分析.xlsx', category: 'excel', size: 340000 },
      { name: '新导入_产品短片.mp4', category: 'video', size: 158000000, thumb: svgThumb('▶', '#39A85F', '#268044') },
      { name: '新导入_说明文档.pdf', category: 'pdf', size: 890000 },
      { name: '新导入_方案汇报.pptx', category: 'ppt', size: 5200000 },
      { name: '新导入_设计说明.md', category: 'md', size: 18000 },
      { name: '新导入_源文件打包.zip', category: 'archive', size: 4500000 },
      { name: '新导入_插画稿.psd', category: 'design', size: 28000000, thumb: svgThumb('PSD', '#E8795C', '#C0504D') },
    ],
    svgThumb,
  };
})();
