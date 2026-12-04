# WsMedia for Codex

WsMedia 在本机 Codex 中提供 10 个 MCP 工具和 18 个技能。构建机需要 Node.js 24 和 pnpm。运行端需要在 PATH 中提供 Node.js 24，使用画布、即梦账号或 GIF 转换时还需配置对应的 Dreamina CLI 或 FFmpeg。即梦账号切换目前使用 Windows 登录态。

## 本地构建与安装

```powershell
pnpm install --frozen-lockfile
pnpm package:codex
pnpm test:codex
codex plugin marketplace add ./dist/codex-marketplace
codex plugin add ws-media@ws-media
codex plugin list
```

打开新 Codex 会话以加载已安装版本。修改插件后重新运行 `pnpm package:codex` 和 `codex plugin add ws-media@ws-media`。工具调用中的 `workspace_root` 是当前项目的绝对目录。相对素材路径、输出和 `.dsh-media-private/` 都从这个目录解析。插件缓存只用于启动服务器和读取打包资源。

## 凭证与付费

- 通过启动 Codex 的进程环境提供所用线路的 `COMFLY_API_KEY`、`APIMART_API_KEY` 或 `GEMINI_API_KEY`。可选 `WS_MEDIA_PROXY_URL` 与 `FFMPEG_PATH` 也从同一环境读取。更改后重新启动 Codex。凭证只由 MCP 适配器交给图片工具。
- 用户明确同意本次付费批次后，才可向 `batch_image` 的 `start` 传 `paid_batch_confirmed: true`。视频提交和画布仍由原工具校验确认参数、积分上限与启动票据。
- 执行启动计划与批准命令时，在项目目录使用插件缓存中的 `scripts/launch-gate.mjs` 绝对路径。批准由用户在真实终端输入确认词。批次图片调度在 MCP 进程内运行，批次进行期间应保持该会话和服务器运行。

## 发布包

`dist/codex-marketplace` 可用于共享本地市场。插件根目录是其中的 `plugins/ws-media`，插件清单版本取自 `package.json`。发布时在目标系统和架构上构建并验证，因为图片处理依赖原生 Sharp 模块。以下命令生成适用于构建机平台的桌面插件 ZIP，清单位于 ZIP 根层级。

```powershell
tar -a -cf dist/ws-media-codex.zip -C dist/codex-marketplace/plugins/ws-media .
```

公开目录提交按 OpenAI 的桌面插件流程审核。发布前使用新会话确认 10 个工具能发现，并用 `pnpm test:codex` 验证相对路径预览、打包语料和批次付费门。发布包由脚本按文件白名单装配，包含运行依赖、技能与所需资料。

[OpenAI 桌面插件提交流程](https://developers.openai.com/plugins/deploy/desktop-only)
