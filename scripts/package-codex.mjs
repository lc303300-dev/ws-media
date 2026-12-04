import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const marketplace = join(root, 'dist', 'codex-marketplace')
const plugin = join(marketplace, 'plugins', 'ws-media')
await mkdir(join(plugin, '.codex-plugin'), { recursive: true })
await mkdir(join(marketplace, '.agents', 'plugins'), { recursive: true })
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const manifest = JSON.parse(await readFile(join(root, 'codex', 'plugin.json'), 'utf8'))
await writeFile(join(plugin, '.codex-plugin', 'plugin.json'), JSON.stringify({ ...manifest, version: pkg.version }, null, 2) + '\n')
await cp(join(root, 'codex', 'mcp.json'), join(plugin, '.mcp.json'))
await cp(join(root, 'codex', 'marketplace.json'), join(marketplace, '.agents', 'plugins', 'marketplace.json'))

for (const entry of ['skills', 'refs', 'LICENSE', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.npmrc', 'patches']) {
  await cp(join(root, entry), join(plugin, entry), { recursive: true })
}
await mkdir(join(plugin, 'docs'), { recursive: true })
for (const file of ['business-rules.md', 'operations.md', 'tool-contracts.md']) {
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

// Invoke the same pnpm CLI that runs this script. A hoisted prod tree contains
// ordinary files that Codex can copy into its plugin cache.
const pnpm = process.env.npm_execpath
if (!pnpm) throw new Error('Run this script through pnpm package:codex')
const install = spawnSync(process.execPath, [
  pnpm, 'install', '--prod', '--frozen-lockfile', '--ignore-scripts', '--config.node-linker=hoisted',
], { cwd: plugin, stdio: 'inherit' })
if (install.error) throw install.error
if (install.status !== 0) process.exit(install.status ?? 1)
console.log(marketplace)
