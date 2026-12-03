// dsh-media-plugins 包入口：按名字 re-export 各工具入口。
// 组合文件通过子路径（dsh-media-plugins/tool-image-gen 等）引用它们，
// 这个 index 只是为了满足包的 main 入口并便于整体 import。
// 由 tsdown 构建到 dist/index.js。
//
// 2026-12-03：本包只保留媒体能力（生成/处理 + 写提示词技能）。
// Agent 定制能力（creative_writer / describe_image / media_cost /
// media_status / Skill 治理）已全部移除。
export * as toolImageGen from './tool-image-gen.ts'
export * as toolBatchImage from './tool-batch-image.ts'
export * as toolVideoGen from './tool-video-gen.ts'
export * as toolCanvas from './tool-canvas.ts'
export * as toolDreaminaAccount from './tool-dreamina-account.ts'
export * as toolGridSplit from './tool-grid-split.ts'
export * as toolVideoToGif from './tool-video-to-gif.ts'
export * as toolPreview from './tool-preview.ts'
// 写提示词技能（媒体能力的组成部分）
export * as toolPromptBatch from './tool-prompt-batch.ts'
export * as toolRevision from './tool-revision.ts'
