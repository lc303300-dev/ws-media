import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const bundleRoot = join(root, 'dist', 'antigravity-plugin')
const plugin = join(bundleRoot, 'ws-media')

await rm(bundleRoot, { recursive: true, force: true })
await mkdir(plugin, { recursive: true })

const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const manifest = JSON.parse(await readFile(join(root, 'antigravity', 'plugin.json'), 'utf8'))
await writeFile(join(plugin, 'plugin.json'), JSON.stringify({ ...manifest, version: pkg.version }, null, 2) + '\n')
await cp(join(root, 'antigravity', 'mcp_config.json'), join(plugin, 'mcp_config.json'))
await cp(join(root, 'antigravity', 'rules'), join(plugin, 'rules'), { recursive: true })

for (const entry of ['skills', 'refs', 'LICENSE', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.npmrc', 'patches']) {
  await cp(join(root, entry), join(plugin, entry), { recursive: true })
}
await mkdir(join(plugin, 'docs'), { recursive: true })
for (const file of ['business-rules.md', 'operations.md', 'tool-contracts.md', 'antigravity.md']) {
  await cp(join(root, 'docs', file), join(plugin, 'docs', file))
}
await mkdir(join(plugin, 'scripts'), { recursive: true })
for (const file of ['codex-mcp.mjs', 'launch-gate.mjs', 'canvas-guard.mjs']) {
  await cp(join(root, 'scripts', file), join(plugin, 'scripts', file))
}
await mkdir(join(plugin, 'dist'), { recursive: true })
for (const entry of await readdir(join(root, 'dist'), { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.js')) {
    await cp(join(root, 'dist', entry.name), join(plugin, 'dist', entry.name))
  }
}

// Install hoisted production dependencies so the plugin directory is self-contained.
const pnpm = process.env.npm_execpath
if (!pnpm) throw new Error('Run this script through pnpm package:antigravity')
const install = spawnSync(process.execPath, [
  pnpm, 'install', '--prod', '--frozen-lockfile', '--ignore-scripts', '--config.node-linker=hoisted',
], { cwd: plugin, stdio: 'inherit' })
if (install.error) throw install.error
if (install.status !== 0) process.exit(install.status ?? 1)
console.log(plugin)
