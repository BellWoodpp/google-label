# 项目记忆（google-label）

## 目标
- 做一个 Manifest V3 的 Chrome 扩展，覆盖 `chrome://newtab`，展示更多常用站点（最多 100），支持自定义站点、隐藏/排序、左右侧边栏分组管理，并支持拖拽整理。

## 当前进度（截至 1.0.5）
- 版本：`manifest.json` 为 `1.0.5`
- New Tab 页面：`newtab.html` + `newtab.css` + `newtab.js`
- 已实现/修复：
  - 站点图标：优先使用 `chrome://favicon2`（浏览器本地缓存），并保留网络兜底与字母回退，避免网络不可达时“所有站点图标都一样”。
  - 侧边栏拖拽：支持把主界面站点拖进左右侧边栏分组；修复“分组折叠时第一次拖只会展开不移动”的问题（通过在 drop 期间保持拖拽状态）。
  - 侧边栏接收 URL：当拖拽来源不是站点卡片（例如拖 URL/文本）时，仍可识别 `DataTransfer` 里的 URL 并加入分组。

## 关键决策
- 存储：优先使用 `chrome.storage.sync`，否则回退 `chrome.storage.local`（见 `newtab.js` 的 `storageArea`）。
  - 注意：卸载扩展通常会清空扩展存储；更新版本不会清空。
- favicon 来源：
  - 首选 `chrome://favicon2`（不依赖外网）
  - 兜底 `https://www.google.com/s2/favicons`（外网可用时）
  - 最后用首字母回退

## 目录结构
- `manifest.json`：扩展声明（新标签页覆盖、权限、图标、版本号）
- `newtab.html`：新标签页 UI
- `newtab.css`：样式
- `newtab.js`：主要逻辑（渲染、存储、拖拽、侧边栏）
- `icons/`：扩展图标（16/32/48/128）
- `google-label-*.zip`：打包产物（上传商店用）
- `docs/CONTEXT.md`：本文件（项目记忆）

## 怎么运行（本地）
1. 打开 `chrome://extensions/`
2. 开启“开发者模式”
3. 点击“加载已解压的扩展程序”，选择仓库目录：`/home/lcl/google-label`
4. 打开新标签页验证

## 怎么打包（上传商店）
- 在仓库目录执行（按版本号修改 zip 文件名）：
  - `zip -r google-label-<version>.zip manifest.json newtab.html newtab.css newtab.js README.md label.png label2.png icons`

## 未完成 TODO
- [x] 增加“导出/导入”数据备份（用于卸载重装后恢复）
- [x] 把临时调试产物（如 `.tmp_*`、裁剪图等）移出仓库或加入 `.gitignore`
- [x] 给“商店素材（Graphic assets）”做一套标准输出（避免上架后图标/裁切与本地预期不一致，见 `docs/STORE_ASSETS.md` 与 `store-assets/`）

## 已知坑
- Chrome Web Store 更新：提交后需要审核发布；发布后用户端可能有延迟（小时~天），可在 `chrome://extensions/` 开启开发者模式后点“更新”强制检查。
- `chrome.storage.sync` 有配额/节流限制，超限会回退或失败；需要对数据规模保持克制。
- 拖拽来源差异：从不同区域拖（卡片/地址栏/选中文本）`DataTransfer.types` 可能不同，需要尽量做兼容。

## 下一步（建议验证清单）
- 验证 favicon：多域名站点图标是否不同，断网/受限网络下是否还能显示合理回退。
- 验证拖拽：
  - 分组折叠状态：第一次拖入应当“展开 + 立即加入”
  - 分组展开状态：拖入/排序/跨侧边栏移动
  - 从侧边栏拖回主区域（如果该流程存在）

## 续作启动提示词（固定）
如果你想快速续作，只发一句：
> 开工

含义：先阅读 `docs/CONTEXT.md` 和 `AGENTS.md`，然后运行 `git status`、`git log -n 20 --oneline`、`git diff`，总结当前状态并按 TODO 继续。

如果你想保存进度并暂停开发，只发一句：
> 收工

含义：按 `AGENTS.md` 的“收工”流程：自动更新版本号、打包 `google-label-<version>.zip`，并把当前工作快照保存到 git（如果尚未 `git init`，需要先初始化 git 才能自动保存）。
