# AGENTS.md（google-label）

本文件用于让后续协作（含 AI）快速进入状态；开始工作前优先阅读 `docs/CONTEXT.md`。

## 工作约定
- 改动范围：尽量做“最小可验证改动”，避免无关重构。
- 语言/风格：`newtab.js` 保持现有风格（函数拆分清晰、变量命名语义化、避免 1 字母变量）。
- 兼容性：这是 Chrome MV3 新标签页覆盖扩展；不要引入需要额外构建链/打包器的方案。
- 资源管理：不要把调试临时文件（例如 `.tmp_*`、截图裁剪、下载 favicon 等）纳入正式产物或提交历史。

## 常用验证命令
- JS 语法检查：`node --check newtab.js`

## 打包与版本
- 版本号：改 `manifest.json` 的 `"version"`，与上传 zip 文件名保持一致。
- 打包命令：
  - `zip -r google-label-<version>.zip manifest.json newtab.html newtab.css newtab.js README.md label.png label2.png icons`

## 不要改/谨慎改
- `google-label-*.zip`：属于发布产物；除非是明确要重新打包并替换对应版本。
- `icons/`：会影响扩展管理页图标；商店展示的图标通常由 Web Store 后台的 Graphic assets 决定。

## 续作启动流程（建议）
1. 先读：`docs/CONTEXT.md`、`AGENTS.md`
2. 看差异：`git log -n 20 --oneline`、`git diff`
3. 按 `docs/CONTEXT.md` 的 TODO 继续

