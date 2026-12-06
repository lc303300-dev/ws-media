import assert from 'node:assert/strict'
import { access, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import sharp from 'sharp'

const ALLOWED_PLUGIN_KEYS = new Set([
  'name', 'displayName', 'description', 'version', 'author',
  'homepage', 'repository', 'logo', 'suggestedPrompts', 'disabled',
])

const root = fileURLToPath(new URL('../', import.meta.url))
const defaultPlugin = join(root, 'dist', 'antigravity-plugin', 'ws-media')
const plugin = resolve(process.argv[2] ?? defaultPlugin)

const rootPkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const manifest = JSON.parse(await readFile(join(plugin, 'plugin.json'), 'utf8'))
assert.equal(manifest.name, 'ws-media')
assert.equal(manifest.version, rootPkg.version)
for (const key of Object.keys(manifest)) {
  assert.ok(ALLOWED_PLUGIN_KEYS.has(key), `Unexpected plugin.json top-level field: ${key}`)
}
assert.ok(Array.isArray(manifest.suggestedPrompts) && manifest.suggestedPrompts.length <= 3)

const rulesText = await readFile(join(plugin, 'rules', 'AGENTS.md'), 'utf8')
assert.ok(!rulesText.startsWith('---'), 'rules/AGENTS.md must not contain YAML frontmatter')

const expectedSkills = (await readdir(join(root, 'skills'), { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
const packagedSkills = (await readdir(join(plugin, 'skills'), { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
assert.deepEqual(packagedSkills, expectedSkills)
for (const skill of packagedSkills) {
  await access(join(plugin, 'skills', skill, 'SKILL.md'))
}

const { mcpServers } = JSON.parse(await readFile(join(plugin, 'mcp_config.json'), 'utf8'))
const config = mcpServers.ws_media
assert.equal(config.command, 'node')
assert.ok(Array.isArray(config.args) && config.args.length > 0)
assert.equal(typeof config.env, 'object')
assert.equal('env_vars' in config, false)
assert.equal('tool_timeout_sec' in config, false)

const resolvedArgs = config.args.map((arg, index) => (
  index === 0 && !isAbsolute(arg) ? resolve(plugin, arg) : arg
))

const workspace = await mkdtemp(join(tmpdir(), 'ws-media-antigravity-'))
// Spawn from workspace (not plugin dir) to verify entrypoint resolution works anywhere.
const transport = new StdioClientTransport({
  command: config.command,
  args: resolvedArgs,
  cwd: workspace,
  env: { ...process.env, ...config.env },
})
const client = new Client({ name: 'ws-media-antigravity-smoke-test', version: '1.0.0' })
try {
  await client.connect(transport)
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map((tool) => tool.name).sort(), [
    'batch_image', 'dreamina_account', 'dreamina_canvas', 'generate_image', 'generate_video',
    'image_preview', 'prompt_batch', 'prompt_revision', 'split_grid_sheet', 'video_to_gif',
  ])
  assert.ok(tools.every((tool) => tool.inputSchema.required.includes('workspace_root')))

  await sharp({ create: { width: 16, height: 8, channels: 3, background: '#446688' } })
    .png().toFile(join(workspace, 'input.png'))
  const preview = await client.callTool({
    name: 'image_preview', arguments: { workspace_root: workspace, image: 'input.png' },
  })
  assert.equal(preview.structuredContent?.ok, true)
  assert.equal(dirname(preview.structuredContent.preview_path), join(workspace, 'outputs', 'previews'))
  await access(preview.structuredContent.preview_path)
  const corpus = await client.callTool({
    name: 'prompt_revision', arguments: { workspace_root: workspace, command: 'corpus_stats' },
  })
  assert.ok(corpus.structuredContent?.corpus_size > 0)

  await assert.rejects(client.callTool({
    name: 'image_preview', arguments: { workspace_root: '.', image: 'input.png' },
  }), /existing absolute directory/)
  await assert.rejects(client.callTool({
    name: 'batch_image', arguments: { workspace_root: workspace, command: 'start' },
  }), /explicit user confirmation/)
  await assert.rejects(access(join(workspace, '.dsh-media-private', 'batch', 'batch.db')))
  console.log(`WsMedia Antigravity: 10 tools, ${packagedSkills.length} skills, plugin manifest, rules/AGENTS.md, paid batch gate`)
} finally {
  await client.close()
  await rm(workspace, { recursive: true, force: true })
}
