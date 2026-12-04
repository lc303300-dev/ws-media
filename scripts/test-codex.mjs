import assert from 'node:assert/strict'
import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import sharp from 'sharp'

const defaultPlugin = fileURLToPath(new URL('../dist/codex-marketplace/plugins/ws-media/', import.meta.url))
const plugin = resolve(process.argv[2] ?? defaultPlugin)
const manifest = JSON.parse(await readFile(join(plugin, '.codex-plugin', 'plugin.json'), 'utf8'))
const { mcpServers } = JSON.parse(await readFile(join(plugin, manifest.mcpServers), 'utf8'))
const config = mcpServers.ws_media
const workspace = await mkdtemp(join(tmpdir(), 'ws-media-codex-'))
const transport = new StdioClientTransport({
  command: config.command,
  args: config.args,
  cwd: resolve(plugin, config.cwd),
})
const client = new Client({ name: 'ws-media-smoke-test', version: '1.0.0' })
try {
  await client.connect(transport)
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(tool => tool.name).sort(), [
    'batch_image', 'dreamina_account', 'dreamina_canvas', 'generate_image', 'generate_video',
    'image_preview', 'prompt_batch', 'prompt_revision', 'split_grid_sheet', 'video_to_gif',
  ])
  assert.ok(tools.every(tool => tool.inputSchema.required.includes('workspace_root')))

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
  console.log('WsMedia MCP: 10 tools, relative image preview, bundled corpus, workspace validation, paid batch gate')
} finally {
  await client.close()
  await rm(workspace, { recursive: true, force: true })
}
