import { realpath, stat } from 'node:fs/promises'
import { isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema, McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js'
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv'
import pkg from '../package.json' with { type: 'json' }
import * as modules from '../dist/index.js'

const tools = new Map()
const validator = new AjvJsonSchemaValidator()
const credentials = new Map()
for (const name of ['COMFLY_API_KEY', 'APIMART_API_KEY', 'GEMINI_API_KEY']) {
  if (process.env[name]) credentials.set(name, process.env[name])
  delete process.env[name]
}
const context = {
  tools: {
    register(tool) {
      const inputSchema = {
        ...tool.parameters,
        properties: {
          ...tool.parameters.properties,
          ...(tool.name === 'batch_image' ? {
            paid_batch_confirmed: {
              type: 'boolean',
              description: 'Required for command=start. Set true only after the user explicitly approves this paid batch.',
            },
          } : {}),
          workspace_root: {
            type: 'string',
            description: 'Absolute path to the current project workspace. Relative media paths and local state use this directory.',
          },
        },
        required: [...(tool.parameters.required ?? []), 'workspace_root'],
      }
      tools.set(tool.name, {
        definition: { name: tool.name, description: tool.description, inputSchema },
        validate: validator.getValidator(inputSchema),
        execute: tool.execute,
      })
    },
  },
  credentials: {
    async resolve(ref) {
      const value = credentials.get(ref)
      return value ? { value } : undefined
    },
  },
}

for (const module of Object.values(modules)) {
  const imageTool = module.name === 'Ws_tool-image-gen' || module.name === 'Ws_tool-batch-image'
  const config = imageTool ? {
    proxyUrl: process.env.WS_MEDIA_PROXY_URL ?? '',
    providerTimeoutMs: 300000,
    taskTimeoutMs: 300000,
  } : {}
  module.apply(context, module.Config(config))
}

const server = new Server({ name: 'ws-media', version: pkg.version }, {
  capabilities: { tools: {} },
  instructions: [
    'Use the current project\'s absolute path as workspace_root. Use these WsMedia tools for WsMedia skills.',
    'Obtain explicit user confirmation for paid actions. Preserve needs_review and resume with the original submit ID.',
    'For launch-gate commands, run from the project directory using the packaged script at ' +
      fileURLToPath(new URL('./launch-gate.mjs', import.meta.url)) +
      '. Approval must come from the user in a real terminal.',
  ].join('\n'),
})

server.setRequestHandler(ListToolsRequestSchema, () => ({
  tools: [...tools.values()].map(tool => tool.definition),
}))

// Several shared helpers resolve relative paths via process.cwd(). Run one call
// at a time so concurrent requests cannot change another call's working directory.
let nextCall = Promise.resolve()
server.setRequestHandler(CallToolRequestSchema, (request, { signal }) => {
  const tool = tools.get(request.params.name)
  if (!tool) throw new McpError(ErrorCode.InvalidParams, 'Unknown WsMedia tool')
  const args = request.params.arguments ?? {}
  const validation = tool.validate(args)
  if (!validation.valid) throw new McpError(ErrorCode.InvalidParams, validation.errorMessage)
  const { workspace_root: workspace, paid_batch_confirmed: batchConfirmed, ...parameters } = args
  if (request.params.name === 'batch_image' && parameters.command === 'start' && batchConfirmed !== true) {
    throw new McpError(ErrorCode.InvalidParams, 'Paid batch_image start requires explicit user confirmation and paid_batch_confirmed=true')
  }

  const call = nextCall.then(async () => {
    signal.throwIfAborted()
    let cwd
    try {
      if (isAbsolute(workspace)) {
        const path = await realpath(workspace)
        if ((await stat(path)).isDirectory()) cwd = path
      }
    } catch {
      // Report the same error for missing and inaccessible directories.
    }
    if (!cwd) throw new McpError(ErrorCode.InvalidParams, 'workspace_root must be an existing absolute directory')

    const previous = process.cwd()
    process.chdir(cwd)
    try {
      signal.throwIfAborted()
      const value = await tool.execute(parameters, { agent: { session: { header: { cwd } } }, signal })
      const json = JSON.stringify(value)
      return {
        content: [{ type: 'text', text: json }],
        structuredContent: JSON.parse(json),
      }
    } finally {
      process.chdir(previous)
    }
  })
  nextCall = call.catch(() => {})
  return call
})

await server.connect(new StdioServerTransport())
