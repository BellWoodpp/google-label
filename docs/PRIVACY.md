# 隐私权政策（Privacy Policy）

生效日期：2025-12-30

本隐私权政策适用于 Chrome 扩展「Google 标签扩展」（以下简称“本扩展”）。本扩展主要用于替换 Chrome 新标签页并展示/管理常用站点快捷方式。

如对本政策有任何疑问，请联系：
- 开发者：StormRobin    
- 邮箱：stormrobin50@gmail.com

---

## 1. 我们是否收集个人信息？

本扩展**不会**将你的数据发送到开发者自有服务器；我们**不**收集、出售或与第三方共享可用于识别你身份的个人信息（例如姓名、地址、邮箱、身份证号等）。

本扩展在本地或通过 Chrome 同步功能处理部分数据，用于实现扩展功能（见下文）。

---

## 2. 本扩展处理的数据类型（用于功能实现）

本扩展可能会在你的设备上处理以下数据：

1) 网络记录（常用站点列表）
- 来源：Chrome `topSites` API（浏览器提供的“常用/最常访问站点”）
- 可能包含：站点 URL、标题（由浏览器提供）
- 用途：在新标签页中展示快捷方式

2) 用户活动（偏好与布局）
- 来源：你在新标签页中的操作（添加/编辑/删除自定义站点、隐藏/排序、侧边栏分组、拖拽整理等）
- 存储位置：Chrome `storage`（优先 `chrome.storage.sync`，否则 `chrome.storage.local`）
- 用途：保存你的布局与偏好设置

3) 网站内容（你保存的链接信息）
- 来源：你手动添加的站点信息、或由浏览器提供的站点标题/链接
- 可能包含：超链接（URL）、你填写的标题
- 用途：在新标签页中展示与管理

4) 书签（仅当你使用“导入书签”功能时）
- 来源：Chrome `bookmarks` API
- 可能包含：书签树中的 URL、标题
- 用途：将书签导入为自定义快捷方式
- 说明：本扩展不会将书签内容发送到开发者服务器

---

## 3. 图标（favicon）与网络请求

为显示站点图标，本扩展可能使用以下方式：

- 优先使用 `chrome://favicon2`（浏览器本地缓存/内部服务）
- 在本地不可用时，可能请求 `https://www.google.com/s2/favicons` 作为兜底

当使用上述外部兜底服务时，你的浏览器可能会向 Google 发送包含站点域名/URL 的请求以获取图标。该请求由浏览器发起并遵循 Google 的相关政策；开发者不会接收该请求的服务器日志或内容。

---

## 4. 数据如何存储与保留

- 本扩展的设置与数据保存在 Chrome 扩展存储中：
  - 若启用 `chrome.storage.sync`：相关数据可能会随你的 Chrome 同步功能在设备间同步（由 Google/Chrome 同步机制处理）。
  - 否则使用 `chrome.storage.local`：数据仅保存在本机。
- 你可以随时在扩展 UI 中删除自定义站点/分组等数据；卸载扩展通常会清除扩展存储数据（以 Chrome 实际行为为准）。

---

## 5. 数据共享与披露

我们不会将你的数据共享给广告商或数据经纪商。

可能的第三方披露仅包括：
- Chrome/Google 同步：当你启用 Chrome 同步且本扩展使用 `chrome.storage.sync` 时，数据可能会在 Google 的同步服务中传输与存储（开发者不可直接访问你的同步数据）。
- 图标兜底请求：当使用 `www.google.com/s2/favicons` 获取站点图标时，你的浏览器会与 Google 服务通信。

---

## 6. 安全

本扩展不设立开发者后端服务，不主动上传你的数据。我们仍建议你：
- 不要在自定义标题中输入敏感个人信息
- 在导出/导入备份文本时妥善保管备份内容

---

## 7. 儿童隐私

本扩展不面向 13 岁以下儿童，也不会有意收集儿童个人信息。

---

## 8. 本政策的变更

如本扩展的权限、数据处理方式或第三方服务发生变化，我们会更新本隐私权政策并调整生效日期。

---

## 9. English Summary (Non-authoritative)

This extension does not send your data to any developer-owned servers. It locally processes and stores data needed to render and manage your New Tab shortcuts (Top Sites, user preferences such as ordering/hiding/grouping, and user-added links). It may fetch favicons via Chrome’s internal `chrome://favicon2` and, as a fallback, via Google `s2/favicons`. If Chrome sync is enabled and the extension uses `chrome.storage.sync`, some settings may be synced by Google/Chrome.

