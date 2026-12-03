# 工作区结构规范

> **适用范围**：所有使用 Ws-Media 的工作目录（本机、其它电脑、多 Agent 共享）。
> **本文件不写任何本机路径**——所有位置都用占位符 + 运行时发现确定。

---

## 一、两个禁止（硬规则）

### 1. 禁止在本包任何文件里写死本机路径

包会推到其它电脑、其它用户名下运行。以下写法**一律不允许**：

```
❌ F:\LiuCan\AI\...          ❌ C:\Users\某人\...      ❌ D:\SE_Work\...
❌ 任何盘符 + 绝对路径出现在 .md / .ts / .ps1 / .yml 里
```

**允许的写法**：

| 场景 | 怎么写 |
|---|---|
| 用户主目录 | `$HOME`（PowerShell）/ `os.homedir()`（TS） |
| DSH 安装目录 | `$env:DSH_HOME`，缺省 `Join-Path $HOME ".dsh"` |
| 包内资产（`refs/` `skills/` `scripts/`） | `packageRootOf(import.meta.url)`（见 `src/shared/pkg-root.ts`） |
| 文档示例 | 占位符：`<DSH 安装目录>` / `<你的 checkout>` / `<工作区>` |
| 画布 / 项目 / 批次 id | 运行时生成或用户指定，不写死 |

**自检命令**（改完文档/脚本跑一次，必须 0 命中）：

```powershell
Select-String -Path (Get-ChildItem -Recurse -File -Include *.ts,*.md,*.ps1,*.yml |
  Where-Object { $_.FullName -notmatch 'node_modules|\\dist\\|\\.git\\' }) `
  -Pattern '[A-Z]:\\|/Users/|~/'
```

### 2. 禁止把运行产物放进仓库

`dist/`、`node_modules/`、`bin/`、`outputs/`、`*.tgz`、`*.bak-*` 全部由 `.gitignore` 拦截。
新增产物目录时**先加 `.gitignore` 条目**，不要先写代码。

---

## 二、工作区三层结构

任何使用本包的工作目录，统一按这三层组织：

```
<工作区>/                           ← 用户随便定，可以是任何目录
├── .dsh-media-private/             ← ① 私有运行时（git 永不跟踪）
│   ├── batches/                    ←    批次任务（含 inputs/ 与 manifest）
│   ├── jobs/                       ←    ≤10 并发池的任务状态
│   ├── locks/providers/            ←    跨进程容量锁
│   ├── logs/                       ←    安全日志（prompt 已脱敏）
│   ├── providers/                  ←    线路熔断状态
│   ├── reports/                    ←    GIF 转换报告等
│   ├── dreamina-accounts/          ←    即梦账号库（只存指纹，不存登录态）
│   ├── canvas-state/               ←    当前画布项目绑定
│   └── corpus-ledger.json          ←    语料检索凭证账本
│
├── outputs/                        ← ② 交付物（用户可见，git 忽略）
│   ├── <批次名>/                   ←    一次生成的成品
│   │   ├── _panels/                ←    多宫格拆出来的独立面板
│   │   └── *.png / *.mp4
│   └── review/                     ←    审阅页（HTML，base64 内嵌）
│
└── <用户源码目录>/                 ← ③ 用户自己的内容（与本包无关）
```

### 三层的边界

| 层 | 谁读写 | 可删? | 进 Git? |
|---|---|---|---|
| `.dsh-media-private/` | 只有本包代码 | 可（丢**失任务状态与账本，需重跑） | **永不** |
| `outputs/` | 用户 + 本包 | 可（丢失已生成产物） | **永不** |
| 用户源码 | 只有用户 | 用户决定 | 用户决定 |

**硬规则**：`outputs/` 与 `.dsh-media-private/` 必须位于**工作区根**，
不能嵌套在用户源码目录里——否则 `pnpm clean`、`git clean` 之类操作会误删。

---

## 三、多 Agent 同时使用

### 3.1 冲突面在哪

同一工作区被多个 Agent 同时使用时，**唯一会冲突的是私有运行时**：

| 资源 | 冲突方式 | 现有保护 |
|---|---|---|
| 图片容量池（默认 10） | 同时提交会超限 | 跨进程文件锁 `locks/providers/image/slot-N.lock` |
| 视频容量池（默认 10） | 同上 | 同上，独立 key |
| 同一 batch job key | 重复提交 | job key 幂等拒绝 |
| 同一画布项目 | 两台机器同时写同一画布 | **无保护**——靠人约定 |
| 语料凭证账本 | 并发写 JSON | 原子写（tmp + rename） |

**已经安全的**：容量锁、job key 幂等、原子写。
**需要约定的**：画布项目唯一性、批次目录命名、审稿产物归属。

### 3.2 多 Agent 约定

| 场景 | 约定 |
|---|---|
| **多个 Agent 同一个工作区** | 共享 `.dsh-media-private/` 是**设计意图**——容量池就是要跨 Agent 共享才不会超限。不要给每个 Agent 配独立私有目录。 |
| **需要隔离时** | 用 `privateDir` 配置项指定**不同**目录（相对工作区），例如 `.dsh-media-private-agentA/`。两个目录=两个独立容量池，超限风险翻倍。 |
| **批次命名** | `YYYYMMDD-HHMM-<短名>`，由工具自动生成。**不要手工改**——它同时是 job key 的一部分。 |
| **画布项目** | **一个对话窗口只用一个画布项目**（用户 2026-10-14 定）。多 Agent 各自对话时，由人指定谁用哪个项目，工具不自动新建。 |
| **审稿产物** | 落在 `outputs/review/`，文件名带 job key。多个 Agent 写不同 job key 不会互相覆盖。 |

### 3.3 绝对不要做的事

- ❌ 手工编辑 `.dsh-media-private/` 里的 `state.json` / `manifest.json`——状态机会拒绝非法迁移
- ❌ 删除 `locks/` 下的锁文件（会破坏跨进程互斥，只能等 stale 超时自动回收）
- ❌ 把 `.dsh-media-private/` 纳入版本控制或打包进交付物（含账号指纹与任务状态）
- ❌ 在 `outputs/` 里手工建子目录放非本包产物（会被清理逻辑当孤儿）

---

## 四、跨机器迁移

包本身可移植，**运行状态不可移植**：

| 内容 | 迁移方式 |
|---|---|
| 代码 / 技能 / 语料 | 直接 `git clone`，无任何本机依赖 |
| API Key | 各机器自己的 `$DSH_HOME/.credentials.yaml`，**不进仓库** |
| 即梦登录态 | Windows 注册表 DPAPI，**不跨机器**——新机器重新 `auth login` |
| `.dsh-media-private/` | 不同步（含锁与账本，同步会冲突） |
| `outputs/` | 用户自己决定怎么搬 |

---

## 五、新增功能时的结构要求

### 5.1 新增工具

```
src/tool-<name>.ts          ← 工具入口，只做参数解析 + 调 shared
src/shared/<domain>-core.ts ← 纯领域逻辑，零 @deepseek-ai 依赖
tests/<domain>-core.test.mjs← 单测覆盖
```

四处登记缺一不可：`tsdown.config.ts` 的 `entry`、`package.json` 的
`exports`（`./<name>` 与 `./Ws_<name>` 两条）、`cordis.patch.yml` 的
`insert`。

### 5.2 新增数据资产

放 `refs/`，且必须满足：

- **不写本机路径**（同第一节）
- 大文件（>1 MB）要在 `refs/NOTICE.md` 说明来源与授权
- 被代码引用时用 `packageRootOf()` 解析，不要用相对当前工作目录的路径

### 5.3 新增运行时产物

- 一律进 `.dsh-media-private/`，按第二节的既有子目录归类
- 需要新子目录时：先加 `.gitignore` 条目 → 在 `private-runtime.ts` 加常量 →
  再写代码
- **产物里不得出现原始 prompt 全文**（用 `redactPrompt()` 只存字符数与 sha256）

---

## 六、自检清单

改完任何结构相关的东西，跑这三条：

```sh
pnpm build          # 构建通过
pnpm test           # 302 个离线单测全绿
```

```powershell
# 本机路径零命中
Select-String -Path (Get-ChildItem -Recurse -File -Include *.ts,*.md,*.ps1,*.yml |
  Where-Object { $_.FullName -notmatch 'node_modules|\\dist\\|\\.git\\' }) `
  -Pattern '[A-Z]:\\|/Users/|~/'
```

```powershell
# 私有目录未被跟踪
git status --porcelain | Select-String '\.dsh-media-private|outputs'
```
