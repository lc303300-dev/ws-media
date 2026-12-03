# 工具契约与硬门

> 从 `AGENTS.md` 拆出（2026-11-24）。各工具的参数语义、硬门与已知坑。
> 改这些工具前先读本文件；改完跑 `pnpm build && pnpm test`。

# 工具契约与硬门

> 从 `AGENTS.md` 拆出（2026-11-24）。各工具的参数语义、硬门与已知坑。
> 改这些工具前先读本文件；改完跑 `pnpm build && pnpm test`。
>
> **2026-12-03**：`creative_writer` / `describe_image` / `media_cost` /
> `media_status` / Skill 治理五个工具已移除，对应的创作门、Skill 线、
> 图片业务 Skill 管线章节一并删除。

## 视频/图片创作线路

- **只有一条视频创作线**：`skills/video-prompt-orchestrator`（导演线）—— 单条走非破坏性提示词门，多素材走批次模式（`prompt_batch` 工具，提供批次/1920px 预览/审阅页）。批次模式下**每段必须先 `prompt_revision search_corpus` 取得一次性检索凭证并经 `authoring_gate(segment=该段 material)` 消费**（账本 `corpus-ledger.json`）；`set_prompts` 拒写没有自己凭证的段。
- **提示词提交前无来源校验**：创作门已随 `creative_writer` 移除，提示词由 Agent 写好后直接提交。
- **短剧 / 剧情 TVC（入口 + 规则库）**：**执行入口 `skills/drama-mode`** —— 用户说「进入短剧模式」触发，按解耦能力集路由：素材层（角色卡 / 场景卡 / 道具卡 / 音色）+ 脚本层（`drama-diagnose` / `drama-dialogue` / `drama-director-script` / `drama-exec-script` / `drama-style-pack` / `drama-prompt`）+ 执行层（`drama-shoot`）；**不强制线性**，用户要哪块做哪块。规则库 `skills/drama-tvc-prompt` 覆盖「文字脚本 → 九列分镜表 → 即梦提示词 → 画板生成」全链路。
  - **执行手册** `references/guided-production-flow.md`（7 步：诊断与信息点 → 台词定稿 → 导演脚本 → 执行脚本 → 通用提示词包 → 即梦提示词 → 交付）。

  - **内部实现** `references/production-pipeline.md`：搭骨架 → 12 项逻辑自检 → 按骨架写正文 → 验收规范化。这是**线性流水线**。
  - **镜头级渲染** `references/shot-level-rendering.md`：补「九列分镜表的一镜一行被拍平成连续画面流」这个缝——【镜头】从全片常量块升级为「本段 2–4 条带时间戳的逐镜行」。含动作模式（因果链五段式 / 打击反馈五项）与**对峙文戏模式**（张力因果链 / 镜头功能配额 / 一句台词不跨镜 / 口型 4–5 字秒 / 微动作四类 / 空间权力）两套规范。方法论参考社区项目 [jiayushi1-ux/script-to-shot-engine](https://github.com/jiayushi1-ux/script-to-shot-engine) v2.3.2（**该仓库无 LICENSE，故为自有表述重写，非原文转载**）；其中 3 条**不采纳**并写明理由：①15 秒 ≥10 镜（对撞「单任务 2–4 镜」与 551 镜实测 4.2 秒/镜）②全局风格锁定只写一次（本项目每段独立提交，必须逐段复制【布光锁定】）③15 秒 1000–2000 字（本项目 40% 是常量块，口径不同）。**素材绑定纪律**：`@角色名` 只是称谓、不是绑定（`classifyVideoPromptCompleteness` 会判 incomplete），仍须裸标签 `图片N`；素材文件若按角色名命名（`刀客甲.png`）会让提示词里的「刀客甲」被判文件名泄漏并拒绝。
- **提示词模板唯一真源**：`skills/video-director-prompt/references/jimeng-standard-template.md`（即梦提示词模板集，据 **13 份官方范例**归纳）。**5 个模板按情况选**——T1 `镜头N` 编号式、T2 时间轴式（`0-1.5秒:` 或 `[00.0-03.0秒|场景名]` + 区块头）、T3 单一镜头内部时间轴、T4 单镜头连续、T5 视频驱动（首句 `严格参考:<视频>的运镜/动作`）。**同一层只用一种分段手段。** 共用配件：素材说明（**逐份声明角色**）、光影三层 `光影: <光源层>，<光行为层>，<色调层>`、音效行、禁止项、画质与稳定性限制。**时间码 / 秒数区间 / 方括号区块头 / `CUT_02 硬切至…` 都是合法写法**；**只有管道符拼接标题被代码层拒绝**。`@Image1`/`参考图片1` 与 fps/码率/模型名尾巴同样禁用。官方范例的 `图片N` 是**素材库内文件名编号**（可跳号、可带 `(2)`），提交前必须按 **图片 → 视频 → 音频 的传入顺序**重编号，同一素材全片同号；`set_prompts` 拒绝超出该段素材数的编号，也拒写没有 `图片N` 绑定的段。回归测试：`tests/order-binding-gate.test.mjs`。
- **直调画布写提示词必须自己绑引用（2026-10-14 事故）**：`jimeng-standard-template.md` 里的裸标签 `图片N`/`视频N` 只在**提交文本层**成立，由 `generate_video` 适配器转成画布绑定；**绕过适配器直调 `dreamina-canvas node create|edit image|video --prompt` 时，裸标签只是普通文本**——读回 `generation.promptParts` 只有一个 `text` 段，画布 UI 里显示死文字。直调必须写 `{{res:<小写规范UUID>}}`（或 `{{node:<nodeId>}}`），并在保存后读回节点自检：`promptParts` 里 `reference` 条目数与素材数一致、`references[]` 份数等于素材数；**槽位顺序按正文首次出现顺序**（`--ref` 的传入顺序不生效）。**技能副本同步**：`$DSH_HOME\skills` 下的副本曾比仓库旧、且缺模板文件——改完仓库 `skills/` 必须同步安装目录。

## 批量生图交付约定（工具级，已固化）

> **只要用了 `batch_image`，就一定有审阅页** —— 这是工具的固定行为，不依赖使用者记得手动调用。

- **自动生成**：`batch_image` 任务结算（scheduler 收尾）后自动写审阅页 `<outputDir>/contact-<jobKey>.html`；显式 `contact_sheet` 命令复用同一实现（`writeReviewPage` in `src/tool-batch-image.ts`）。
- **图片必须内嵌（所有交付给用户的 HTML，不只审阅页）**：缩略图一律 data URI（`data:image/jpeg;base64,…`）嵌入，并用自适应 CSS grid 排版。根因：**DSH 侧边栏的 HTML 预览器不加载相对图片资源** —— 静态模式只保留行内样式与 `data:` 图片（脚本、外链、`href` 全被剥离），交互模式只解析相对的 `.js`/`.css` 依赖；因此 `<img src="相对路径">` 或 `file://` 在该预览器里**一定**显示成坏图（用本地浏览器打开反而正常，极易误判为"页面没问题"）。内嵌失败或预览缺失时渲染 `.rv-miss` 占位（"预览缺失"），**绝不退回路径**。这条同样约束 agent 手写的索引页 / 报告页 / 对比页，而不只是三个内置审阅页。回归测试：`tests/batch-review-page.test.mjs`（`/<img src="(?!data:)/` 断言）、`tests/prompt-batch-core.test.mjs`。
- **一任务一页**：页面只含该次任务的图（含未落地槽位占位），不累积历史批次、**不渲染参考图** —— `original_image` / `reference_images` 即使传入也被忽略（旧的 “slot 0 = 原始／参考图” 行为已移除）。
- **原图另行交付**：审阅页内是缩略图；原始分辨率的成品图按原尺寸交付，不缩小。
- **审阅页必带勾选与复制名称（全管线）**：三张审阅表（`batch_image` 联系表、`split_grid_sheet` 拆格审阅页、`prompt_batch` 参考图审阅页）共用 `src/shared/review-ui.ts` 的勾选组件 —— 每张图一个复选框，粘性工具栏显示"已选 N / 共 M"并提供 **复制勾选名称** / **复制勾选路径** / 全选 / 清空。复制走 `navigator.clipboard` → `execCommand` → 预选中 textarea 三级兜底（`file://` 查看器拦截脚本复制时仍可 Ctrl+C）。改审阅页 HTML 时不得退回"只有文件名、没有勾选"的旧形态。
- **单图多小图必须在审阅页拆开（`src/shared/grid-detect.ts`）**：落地候选若是九宫格（3×3）/ 四宫格（2×2）/ 六宫格（2×3）/ 八宫格（2×4）/ 十六宫格（4×4）等拼版，审阅页把它拆成独立面板文件（`<outputDir>/<jobKey>/_panels/<group>-<slot>-rNcM.png`）并逐张列出。**审阅页只出现拆出来的小图** —— 拆分前的那张九宫格/四宫格整图既不渲染、也不再给勾选项（也不重复 embed，省掉一次 900px 缩略图；整图文件仍留在成品目录 `<jobKey>/<group>/` 里）。`split_grid_sheet` 的拆格审阅页同理，只在标题行打印源图路径，不重复展示源图。检测很保守：内部格线必须是**窄带**（≤ 轴的 3%，亮线或暗缝均可，故天空/阴影不会被误判）、必须**横贯整轴**（≥80% 像素在同侧）、必须落在 1/4、1/3、1/2、2/3、3/4 的 ±4.5% 内，且每个面板都要有内容（非纯色/纯白）；按面板数从多到少取第一个全部满足的布局（所以真 3×3 不会被当 2×2、真 4×4 不会被当 2×2）。**无缝拼版检测不到就绝不猜**；需要拆就在 manifest 组里写 `grid: "3x3"`（也接受 `2×2`/`2*3`/`1:2`），声明与检测不一致时按声明**等比切割**并在页面标注。回归测试：`tests/grid-detect.test.mjs`、`tests/review-ui.test.mjs`、`tests/batch-review-page.test.mjs`、`tests/grid-split.test.mjs`。
- **并发口径（不要改小）**：`batch_image` 不写 `concurrency` 就是**默认 10**（= 共享图片池上限），`deadline = ceil(张数÷并发)×90s + 并发s`。**不要在 manifest 或技能文档里把默认写死成 `concurrency: 1`** —— 实测 75 张：并发 10 约 11 分钟，串行约 36 分钟。`start` 回执会在 manifest 显式钉住低于 10 的并发时给出 ⚠ 提示。
- **失败即停、不自动补跑**：每条候选只走一条线路（选定前只做免费的熔断/凭证检查），失败即终；到点（deadline + 宽限）**硬停**，只收集已落地的成功图写审阅页，缺失槽位由用户决定是否换新组 id 重排。
- **单张超时必须显式钉住（上游慢速期尤其重要）**：`IMAGE_SECONDS_PER_CANDIDATE = 90` 只是**默认**预算，可在 `cordis.patch.yml` 的 `Ws_tool-image-gen` / `Ws_tool-batch-image` 用 `providerTimeoutMs` / `taskTimeoutMs` 覆盖（现为 **300000**，即 300s）。上游渠道高峰期实测单张 **121–195s**：90s 预算会让工具先放弃、上游却继续跑完并计费（`timeout_before_submit` + 后台消费记录），等于空烧。改这两个值时同步调整 manifest 的 `deadline_seconds`（慢速期用 1800）。回归测试：`tests/shared-symbol-imports.test.mjs`。
- **共享符号必须显式导入**：tsdown/esbuild **不做类型检查**，漏 `import` 不会在构建期报错，只会在运行时抛 `X is not defined` 并**掩盖真实失败原因**（曾发生：`media-client.ts` 用了 `MediaError` 却没导入，所有慢请求的失败分类被打成 `MediaError is not defined`）。改 `src/shared/*.ts` 后务必跑 `pnpm test`（含导入一致性回归）。
- **工具返回值必须过 `jsonSafe`（DSH 硬性校验）**：DSH 要求工具返回值是无损 JSON，对象里只要出现 `undefined` 键，整个调用就会失败并报 `value is not lossless JSON`。而 `required_action` / `request_id` / 失败项的 `submit_id` 这类字段在成功路径上天然缺席 —— `dreamina_account` 与 `dreamina_canvas` 都真实踩过。新增或修改工具返回时统一用 `src/shared/json-safe.ts` 包一层（`generate_video` 的三条返回路径已接入）。
- **改含中文的文本文件必须显式 UTF-8（会静默损坏数据）**：Windows PowerShell 5.1 的 `Get-Content -Raw` / `Set-Content` 对**没有 BOM** 的 UTF-8 文件按 ANSI(GBK) 解码与编码，改一次就把中文写成乱码，而且 `-replace` 的锚点也会失配（征兆：本该命中的替换却报告 0 处）。本仓库的 `AGENTS.md`、`skills/**/*.md` 都是无 BOM UTF-8。正确写法是显式编码：`[System.IO.File]::ReadAllText($p, (New-Object System.Text.UTF8Encoding($false)))` 读、`[System.IO.File]::WriteAllText($p, $text, $sameEncoding)` 写；`rg` / `Select-String` 只用于查看。写完必须核对 diff 行数（正常是 1 行改动；出现十几行删除就是写坏了）并读回确认中文正常。
- **洗图强制 Gemini（工具层硬门，不是靠记忆）**：洗图（技能 `image-repaint-cleanup`：去绘画感 / 写实化重渲染 / UE5 化 / 高清化）**只允许** `comfly-gemini-flash-preview`（2K-only），绝不落到默认的 `comfly-gpt-image-2-4k`。硬门实现：`generate_image` 传 `repaint: true`、`batch_image` 的 manifest 顶层写 `"repaint": true`；`src/shared/adapters.ts` 的 `REPAINT_IMAGE_PROVIDER` / `resolveRepaintImageProvider` 是单一事实来源（未点名补成 Gemini，点名任何其他线路直接 `input_error`，拒绝发生在任何 task 落库与任何付费调用之前），`src/shared/batch-core.ts` 的 `validateManifest` / `flattenTasks` / `jobKeyFor` 负责批次侧（洗图标记进 job key，故同一素材的洗图批与普通批不会互相去重顶掉）。**技能文本与工具描述都不得退化成"默认线路"口径**。回归测试：`tests/image-repaint-gate.test.mjs`。
- **改完仓库 `skills/` 必须同步到 `$DSH_HOME\skills`**：DSH 从 `$DSH_HOME\skills` 发现技能，只改仓库等于没改（2026-10 两次事故：副本比仓库旧、`image-repaint-cleanup` 整个缺失，技能根本加载不到）。同步用 `setup.ps1`（对 `skills/` 全量 `Copy-Item -Recurse -Force`）或手工复制该技能目录；`scripts/verify-deployment.ps1` 现在会硬校验洗图副本存在且带 `repaint` 与 `comfly-gemini-flash-preview` 两个标记（其余技能副本漂移只 warn）。改 `src/` 后 `dist/` 必须重建（`pnpm build`），profile 用 `link:` 安装，**重启 dsh 后新契约才生效**。
- 实现落在 `src/shared/batch-core.ts` 的 `buildContactSheetHtml`（async，依赖 `sharp`）。

## 视频批量提交约定（工具级，已固化）

> **一次 `generate_video` 调用按管线容量装满，绝不按时长分组** —— 用户 2026-10-06 明确的提交口径。

- **容量**：`videoCapacity`（`Ws_tool-video-gen` 配置项，默认 **10**，常量 `DEFAULT_VIDEO_CAPACITY`）。一次调用用 `tasks[]` 装满容量个任务；画布 CLI 侧每个任务是**独立**的「保存→报价→批准→运行」链，`runCanvasVideoBatch` 内的 `mapWithConcurrency` 用它限制**同时在跑的提交数**，超出的任务排队而不是失败。降并发只需改 `videoCapacity`，无需改代码。
- **逐任务时长**：`tasks[].duration`（4-30 秒）让每个任务保留自己的时长，所以**不同时长的段可以放进同一次调用**。解析顺序：显式 `tasks[].duration` → 该段 prompt 自带的时长提示（`视频时长：N 秒`）→ 调用级 `duration`（`buildSpecs`，`src/tool-video-gen.ts`）。
- **确认门（付费安全，不可绕过）**：单一时长仍用 `video_confirmation_duration=<整数>`（兼容 `5s`/`5秒`）；**多时长批次必须额外传 `video_confirmation_durations="12,15,15"`**（逗号/空格/斜杠分隔皆可，去重排序后与最终集合全等才放行），否则拒绝提交 —— 未确认的逐段时长绝不会进入付费通道（`confirmationGateErrorForDurations`，`src/shared/video-pipeline.ts`）。
- **批次计划**：`prompt_batch run_batch` 已按容量切分，返回 `submission.calls[]`（每次调用 ≤ capacity 个任务），每个 task 带自己的 `duration` 与 `asset_manifest` 标签绑定；`set_visuals` 支持逐段写 `duration`。计划消息会显式提示 “fill each call to capacity — never split by duration”。
- **提交必须零转录（2026-10-06 事故后固化）**：`run_batch` 会把每次调用的 tasks 写成 `<batch>/submission-callN.json`，**提交时必须把该文件路径传给 `generate_video` 的 `tasks_path`**，不要手工把 prompt 重抄进 `tasks[]` —— 曾发生 Agent 重抄导致 3 段（T1/T3/T5a）提交文本与审阅版不一致（错别字、漏句、少 116/15 字），视频已付费生成却与用户确认的提示词不符。`tasks_path` 优先于入参 `tasks`，按字节读取审阅版提示词；确认项（`video_confirmation_model` / `video_confirmation_resolution` / `video_confirmation_duration(s)`）仍须**显式**传入。
- **回归测试**：`tests/video-task-duration.test.mjs`（per-task duration 解析 + 容量默认值）、`tests/video-pipeline.test.mjs`（确认门单值/集合两种语义）。改 `video-policy.ts` / `video-pipeline.ts` / `tool-video-gen.ts` / `tool-prompt-batch.ts` 后必须跑 `pnpm test`。
