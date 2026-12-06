# WsMedia for Antigravity

使用 `ws_media` MCP 工具与随附技能时，遵循以下宿主适配约定：

1. **必填 `workspace_root`**：调用 `ws_media` 的任何 MCP 工具时，必须把当前项目工作区的绝对目录传入 `workspace_root`。所有相对素材路径、`outputs/` 和 `.dsh-media-private/` 都从该目录解析。
2. **看图工具映射**：技能文档中提到 `read_image` 时，在 Antigravity 中直接调用内置 `read_file` 读取图片文件（先用 `image_preview` 生成不超过 1920px 的 JPEG 预览再看图）。
3. **Python 命令回退（Windows）**：技能说明里的脚本若写 `python ...` 且当前环境命中 Windows 应用商店占位符报错，改用 `py ...`（或当前可用的 Python 3 可执行文件）执行。
4. **付费门与启动门**：
   - 仅在用户明确批准本次付费批次后，才可向 `batch_image` 的 `start` 传 `paid_batch_confirmed: true`。
   - `generate_video` 默认只建节点不自动开始；仅在用户明确要求自动开始时，先用 `scripts/launch-gate.mjs plan` 登记计划，再请用户在真实终端运行 `approve` 并输入确认词获取一次性 `launch_ticket`。严禁在非交互进程中尝试绕过终端批准。
   - 出现 `needs_review` 时禁止自动重试或换线重放，保留原 `submit_id` 如实上报。
