# dsh-media-plugins 安装引导
# 用法: powershell -NoProfile -ExecutionPolicy Bypass -File .\setup.ps1
#
# 只做四件事：检查即梦画布 CLI → 写 API Key → 引导即梦登录 → 安装技能。
# 本包不含任何 Agent 定制能力（creative_writer / describe_image /
# media_cost / media_status / Skill 治理均已于 2026-12-03 移除）。
[CmdletBinding()]
param(
    # 非交互模式（给 Agent / CI 用）：跳过所有 Read-Host（Key 输入、即梦登录确认），
    # 只做能自动完成的部分（画布 CLI 检查、provider 注册、技能复制、ffmpeg 检查）。
    [switch]$NonInteractive
)
$ErrorActionPreference = "Stop"

$DSH_HOME = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME ".dsh" }
$credFile = Join-Path $DSH_HOME ".credentials.yaml"
$settingsFile = Join-Path $DSH_HOME "settings.yaml"

Write-Host "== dsh-media-plugins setup ==" -ForegroundColor Cyan

# 1. 确保即梦画布 CLI（dreamina-canvas）可用
#    旧 `dreamina` CLI 自 2026-11 起停止维护，仓库已完全迁移到画布 CLI，不再随包分发旧二进制。
Write-Host ""
Write-Host "[1/4] 检查即梦画布 CLI (dreamina-canvas)..." -ForegroundColor Yellow
$canvasCmd = $null
try { $canvasCmd = (Get-Command dreamina-canvas.exe -CommandType Application -ErrorAction Stop).Source } catch {}
if (-not $canvasCmd) {
    $fallback = Join-Path $HOME "bin\dreamina-canvas.exe"
    if (Test-Path $fallback) { $canvasCmd = $fallback }
}
if ($canvasCmd) {
    Write-Host "  已安装: $canvasCmd" -ForegroundColor Green
} else {
    Write-Host "  未检测到 dreamina-canvas，运行官方安装器…" -ForegroundColor Yellow
    irm https://jimeng.jianying.com/canvas-cli/install.ps1 | iex
    try { $canvasCmd = (Get-Command dreamina-canvas.exe -CommandType Application -ErrorAction Stop).Source } catch {}
    if (-not $canvasCmd) { $canvasCmd = Join-Path $HOME "bin\dreamina-canvas.exe" }
    Write-Host "  安装后位置: $canvasCmd" -ForegroundColor Green
}

# 2. 引导输入两个 Key，写入 .credentials.yaml
Write-Host ""
Write-Host "[2/4] 配置 API Key（写入 $credFile）" -ForegroundColor Yellow
$creds = @{}
if (Test-Path $credFile) {
    Get-Content $credFile | ForEach-Object {
        if ($_ -match '^\s*([A-Za-z0-9_]+)\s*:\s*(.+)\s*$') {
            $creds[$matches[1]] = $matches[2].Trim()
        }
    }
}
function Read-Key([string]$name, [string]$prompt, [string]$current) {
    if ($NonInteractive) { return $current }
    if ($current) {
        $answer = Read-Host "$prompt（已有 $($current.Substring(0,4))…，回车保留，输入 n 清空，输入新值覆盖）"
        if ($answer -eq '') { return $current }
        if ($answer -eq 'n') { return $null }
        return $answer
    } else {
        $answer = Read-Host $prompt
        if ($answer -eq '') { return $null }
        return $answer
    }
}
Write-Host "  官方入口（先去充值 / 获取 Key 再填）：" -ForegroundColor Gray
Write-Host "    Comfly:   充值 https://pay.comfly.chat/pay/ ｜ 获取/管理 https://comfly.chat" -ForegroundColor Gray
$comfly = Read-Key "COMFLY_API_KEY" "Comfly Key（生图主通道，可留空跳过）" $creds["COMFLY_API_KEY"]
if ($comfly) { $creds["COMFLY_API_KEY"] = $comfly }
# 新版 DSH 的凭据库是 { version, refs, records } 结构；旧脚本那种整文件重写会破坏它。
# 检测到结构就只提示、不改写（Key 请走 DSH 的 设置 -> 模型/凭据 页）。
$structuredCreds = $false
if (Test-Path $credFile) {
    $rawCreds = [System.IO.File]::ReadAllText($credFile, [System.Text.UTF8Encoding]::new($false))
    if ($rawCreds -match '(?m)^refs:\s*$') { $structuredCreds = $true }
}
if ($structuredCreds) {
    Write-Host "  检测到新版凭据库（refs/records 结构）：为免破坏结构，setup 不改写 $credFile。" -ForegroundColor Yellow
    Write-Host "  请在 DSH 的 设置 -> 模型/凭据 页写入 COMFLY_API_KEY（工具会从凭据服务读取）。" -ForegroundColor Yellow
} else {
    $lines = $creds.GetEnumerator() | ForEach-Object { "$($_.Key): $($_.Value)" }
    $lines | Set-Content -LiteralPath $credFile -Encoding UTF8
    Write-Host "  已写入 $credFile" -ForegroundColor Green
}

# 5. 引导即梦画布 CLI 登录
Write-Host ""
Write-Host "[3/4] 即梦登录（生成线路，OAuth 设备授权）" -ForegroundColor Yellow
Write-Host "  即将运行: $canvasCmd auth login" -ForegroundColor Gray
Write-Host "  终端/浏览器会给出授权入口，请在已登录即梦账号的浏览器里完成授权。" -ForegroundColor Gray
Write-Host "  即梦创作平台（会员/积分充值）：https://jimeng.jianying.com" -ForegroundColor Gray
if ($NonInteractive) {
    Write-Host "  [非交互] 跳过登录；需要时手动运行: `"$canvasCmd`" auth login" -ForegroundColor DarkGray
} else {
    $doLogin = Read-Host "  现在登录？（y/n，回车=y）"
    if ($doLogin -eq '' -or $doLogin -eq 'y') {
        & $canvasCmd auth login
    }
}

# 6. 安装业务技能到 $DSH_HOME/skills（DSH 技能发现根，重启后生效）
Write-Host ""
Write-Host "[4/4] 安装 Studio 技能到 $DSH_HOME\skills" -ForegroundColor Yellow
$skillRoot = Join-Path $DSH_HOME "skills"
$srcSkills = Join-Path $PSScriptRoot "skills"
if (Test-Path $srcSkills) {
    New-Item -ItemType Directory -Force -Path $skillRoot | Out-Null
    Get-ChildItem $srcSkills -Directory | ForEach-Object {
        Copy-Item $_.FullName (Join-Path $skillRoot $_.Name) -Recurse -Force
        Write-Host "  技能: $($_.Name)" -ForegroundColor Green
    }
} else {
    Write-Host "  skills 目录不存在，跳过" -ForegroundColor Yellow
}

# ffmpeg 检查（video_to_gif 需要）
Write-Host ""
$ffmpegFound = $false
try { $null = Get-Command ffmpeg -ErrorAction Stop; $ffmpegFound = $true } catch {}
if (-not $ffmpegFound -and -not (Test-Path "C:\Program Files\oopz\ffmpeg.exe")) {
    Write-Host "  [提示] 未检测到 ffmpeg；video_to_gif 需要它（可安装或用 FFMPEG_PATH 指定路径）。" -ForegroundColor Yellow
} else {
    Write-Host "  ffmpeg 可用：video_to_gif 就绪" -ForegroundColor Green
}

Write-Host ""
Write-Host "== 完成 ==" -ForegroundColor Cyan
Write-Host "  1. 用 link / junction 安装本 bundle（见 README「安装」）。不要用 dsh plugin add：它会把依赖装进 profile，可能让 DSH 启动崩溃。"
Write-Host "  2. 生图需 VPN 代理：按需改 cordis.patch.yml 的 proxyUrl。"
Write-Host "  3. 重启 dsh 后即可使用 generate_image / generate_video / dreamina_canvas / batch_image / prompt_batch / prompt_revision / video_to_gif / image_preview / split_grid_sheet / dreamina_account。"
Write-Host ""
Write-Host "  官方充值与 API 管理入口：" -ForegroundColor Cyan
Write-Host "    Comfly:   充值 https://pay.comfly.chat/pay/ ｜ 管理 https://comfly.chat" -ForegroundColor Cyan
Write-Host "    即梦:     https://jimeng.jianying.com（创作平台，登录后会员/积分充值）" -ForegroundColor Cyan
