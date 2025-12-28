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

## 触发词：开工
当用户只说“开工”时，按以下固定流程执行并给出简要总结，然后继续做 `docs/CONTEXT.md` 里的 TODO：
1. 阅读：`docs/CONTEXT.md`、`AGENTS.md`
2. 运行并汇总输出：
   - `git status`
   - `git log -n 20 --oneline`
   - `git diff`
3. 总结当前状态（改动点/风险/下一步），按 TODO 继续推进

注：如果当前目录还没 `git init`，上述 git 命令会失败；此时先提示用户初始化 git。

## 触发词：收工
当用户只说“收工”时，按以下固定流程“保存当前进度”，然后停止继续开发（等待下次“开工”）：
1. 若当前目录不是 git 仓库：提示用户先执行 `git init`（以及可选的首次提交），否则无法自动保存历史快照。
2. 若是 git 仓库：
   - 运行 `git status` 简要确认改动
   - 自动更新版本号：对 `manifest.json` 的 `"version"` 做 patch 递增（例如 `1.0.4 -> 1.0.5`）
   - 自动打包 zip：生成 `google-label-<version>.zip`（用于上传 Chrome Web Store）
   - 执行 `git add -A`
   - 执行 `git commit -m "WIP: shougong v<version> <timestamp>"`（zip 默认在 `.gitignore` 里，不会被提交）
3. 输出最近几条提交（例如 `git log -n 5 --oneline`），并提示 zip 产物路径

可选：用脚本一键执行 `scripts/shougong.sh`。
