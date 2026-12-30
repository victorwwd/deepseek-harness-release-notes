# dsh-release-notes

在 DSH 左下角的桌面版「新版本」提示上悬停时，直接预览对应版本的官方发布日志。

![发布日志悬停预览效果图](docs/screenshots/preview-zh.png)

## 使用

1. 安装并启用本插件（**插件** → **安装本地插件**，或安装当前目录）。
2. 当 DSH 左下角出现「**新版本**」提示时，把鼠标停在上面。
3. 浮层出现后，将鼠标移入浮层，用滚轮或触控板上下滚动查看完整日志；浮层限高，不会撑满窗口。
4. 可以点击浮层右上角的关闭按钮、按 `Escape`，或把鼠标移出浮层来关闭（键盘焦点仍在浮层内或按钮上时会保留）。键盘聚焦到「新版本」按钮时也会打开；按 `↓` 可把焦点移入日志滚动区（加载或错误状态则移到关闭/重试按钮），按 `Tab` 可从按钮进入浮层。
5. 点击原生「新版本」按钮仍执行 DSH 原本的更新操作，本插件不拦截或改变它。

## 数据来源

发布日志来自 DeepSeek Harness 官方仓库的 GitHub Releases 订阅：

- [DeepSeek-Harness Releases](https://github.com/deepseek-ai/DeepSeek-Harness/releases)
- `releases.atom` 由 Host 端拉取、缓存并解析；客户端只收到经过白名单处理的文本、代码片段和 `http(s)` 链接，不接收原始 HTML。
- 日志按 DSH 当前界面语言显示中文或英文分段；若目标版本不在最近订阅中或无法确定目标版本，会显示提示和最近一期日志。

## 行为与限制

- 原生更新控件显示「新版本」、下载进度、「安装并重启」或重试状态时都可识别；详情浮层使用独立 `shell.overlay` 席位，不替换 DSH 原生设置界面或更新按钮。
- 首次打开会从 GitHub 获取订阅（随后缓存约 2 分钟）；断网或订阅不可用时浮层会显示错误和「重试」按钮。
- 这是独立的第三方插件，不修改 DSH 安装文件，也不自动下载或安装更新。
- 仅在 DSH 桌面端（Electron）的「新版本」提示上生效；普通浏览器没有此入口。

## 开发

- `index.js`：Host 插件入口与同源 `GET /api/dsh-release-notes/release` 路由。
- `release-notes.js`：Atom 获取、解析和 HTML 白名单转换。
- `client.js`：`shell.overlay` 悬停浮层与交互。
- 运行解析器测试：`npm test`（或 `node --test test/release-notes.test.js`）
