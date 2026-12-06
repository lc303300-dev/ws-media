import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ENV_KEYS = ['COMFLY_API_KEY', 'APIMART_API_KEY', 'GEMINI_API_KEY', 'WS_MEDIA_PROXY_URL', 'FFMPEG_PATH']
const MANAGED_DIRS = ['dist', 'docs', 'node_modules', 'patches', 'refs', 'rules', 'scripts', 'skills']
const MANAGED_FILES = ['.npmrc', 'LICENSE', 'package.json', 'plugin.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']

function argValue(name) {
  const argv = process.argv.slice(2)
  const index = argv.indexOf(`--${name}`)
  if (index >= 0 && index + 1 < argv.length) return argv[index + 1]
  const eq = argv.find((item) => item.startsWith(`--${name}=`))
  return eq ? eq.slice(name.length + 3) : undefined
}

const root = fileURLToPath(new URL('../', import.meta.url))
const source = resolve(argValue('source') ?? join(root, 'dist', 'antigravity-plugin', 'ws-media'))
const workspaceArg = argValue('workspace')
const targetArg = argValue('target')
const proxyArg = argValue('proxy')

const target = resolve(
  targetArg
    ? targetArg
    : workspaceArg
      ? join(resolve(workspaceArg), '.agents', 'plugins', 'ws-media')
      : join(homedir(), '.gemini', 'config', 'plugins', 'ws-media'),
)

const sourceInfo = await stat(source).catch(() => null)
if (!sourceInfo?.isDirectory()) {
  throw new Error(`Packaged Antigravity plugin not found at ${source}. Run "pnpm package:antigravity" first.`)
}

let existingEnv = {}
try {
  const existingConfig = JSON.parse(await readFile(join(target, 'mcp_config.json'), 'utf8'))
  if (existingConfig?.mcpServers?.ws_media?.env && typeof existingConfig.mcpServers.ws_media.env === 'object') {
    existingEnv = existingConfig.mcpServers.ws_media.env
  }
} catch {
  // Fresh install or unreadable previous mcp_config.json.
}

await mkdir(target, { recursive: true })
for (const dir of MANAGED_DIRS) {
  await rm(join(target, dir), { recursive: true, force: true })
  await cp(join(source, dir), join(target, dir), { recursive: true })
}
for (const file of MANAGED_FILES) {
  await cp(join(source, file), join(target, file), { force: true })
}

const templateConfig = JSON.parse(await readFile(join(source, 'mcp_config.json'), 'utf8'))
const mergedEnv = {}
for (const [key, value] of Object.entries(existingEnv)) {
  if (typeof value === 'string' && value.length > 0) mergedEnv[key] = value
}
for (const key of ENV_KEYS) {
  if (!mergedEnv[key] && typeof process.env[key] === 'string' && process.env[key].length > 0) {
    mergedEnv[key] = process.env[key]
  }
}
if (typeof proxyArg === 'string' && proxyArg.length > 0) {
  mergedEnv.WS_MEDIA_PROXY_URL = proxyArg
}

const serverEntry = join(target, 'scripts', 'codex-mcp.mjs').replace(/\\/g, '/')
const installedConfig = {
  ...templateConfig,
  mcpServers: {
    ...templateConfig.mcpServers,
    ws_media: {
      ...templateConfig.mcpServers.ws_media,
      args: [serverEntry],
      env: mergedEnv,
    },
  },
}
await writeFile(join(target, 'mcp_config.json'), JSON.stringify(installedConfig, null, 2) + '\n', 'utf8')

const configuredKeys = Object.keys(mergedEnv)
console.log(`Installed ws-media Antigravity plugin to: ${target}`)
console.log(`MCP server entrypoint: ${serverEntry}`)
console.log(`Configured env keys (values hidden): ${configuredKeys.length ? configuredKeys.join(', ') : '(none)'}`)
