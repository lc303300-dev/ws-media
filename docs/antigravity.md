# WsMedia for Antigravity

WsMedia 在 Antigravity 中以标准插件形式提供 10 个 MCP 媒体工具、`rules/AGENTS.md` 宿主适配规则以及仓库全量技能。构建机需要 Node.js 24 与 pnpm；运行端需要在 PATH 中提供 Node.js 24，使用画布、即梦账号或 GIF 转换时还需配置对应的 `dreamina-canvas` CLI 或 FFmpeg。

## 本地打包与安装

```powershell
pnpm install --frozen-lockfile
pnpm install:antigravity
pnpm test:antigravity
```

`pnpm package:antigravity` 会将自包含运行时输出到 `dist/antigravity-plugin/ws-media/`。
`pnpm install:antigravity` 会把该插件安装到全局 `$HOME/.gemini/config/plugins/ws-media/`，并自动把 `mcp_config.json` 中的 `codex-mcp.mjs` 解析为安装目录的绝对路径（避免因 MCP 进程启动目录不同导致找不到入口脚本）。

如需安装到指定项目工作区（`.agents/plugins/ws-media/`）：

```powershell
node scripts/install-antigravity.mjs --workspace <工作区路径>
```

## 凭证与代理配置

安装插件时，`install-antigravity.mjs` 会保留目标 `mcp_config.json` 中已有的 `env` 配置，避免升级覆盖密钥。按需在插件目录的 `mcp_config.json` 中填入对应线路凭证与代理（或从启动环境变量传入）：

```json
{
  "mcpServers": {
    "ws_media": {
      "command": "node",
      "args": ["<插件目录>/scripts/codex-mcp.mjs"],
      "env": {
        "COMFLY_API_KEY": "<你的 Comfly Key>",
        "WS_MEDIA_PROXY_URL": "http://127.0.0.1:7897"
      }
    }
  }
}
```

也可以在安装时通过参数或环境变量写入（脚本不会在终端回显密钥值）：

```powershell
node scripts/install-antigravity.mjs --proxy http://127.0.0.1:7897
```

## 宿主差异说明（由 `rules/AGENTS.md` 自动桥接）

- **`workspace_root`**：所有 MCP 工具调用均需传入当前工作区的绝对路径。
- **看图**：技能中的 `read_image` 步骤在 Antigravity 中对应内置 `read_file`（支持直接读取 `image_preview` 生成的预览图）。
- **Python 脚本**：`image-redraw`、`image-repaint-cleanup` 与部分短剧检查脚本调用 Python；若 Windows 上 `python` 命中应用商店别名，改用 `py` 运行。
- **视频启动门**：`scripts/launch-gate.mjs` 的 `approve` 命令强制检查真实终端 TTY，必须在用户本人的终端窗口中执行批准，Agent 的非交互命令窗口无法替代。
