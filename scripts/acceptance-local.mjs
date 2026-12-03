#!/usr/bin/env node
/**
 * 离线端到端验收（零费用）：走通所有不触发付费的媒体链路并输出报告。
 * 覆盖：批次调度数学 + 审阅页、图片归一化/预览、GIF。
 * 用法：node scripts/acceptance-local.mjs
 * 产物：<workspace>/outputs/acceptance/ 下（预览、审阅页、GIF、联系表、报告 JSON）。
 */
import { mkdirSync, writeFileSync, rmSync, copyFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { validateManifest, computeDeadline, flattenTasks, buildContactSheetHtml } from '../src/shared/batch-core.ts'
import { normalizeProviderImage, makePreview } from '../src/shared/image-ops.ts'
import { buildReviewHtml, buildReviewItems } from '../src/shared/prompt-batch-core.ts'
import { videoToGif, resolveFfmpeg } from '../src/shared/gif-core.ts'
import { sha256File } from '../src/shared/private-runtime.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'outputs', 'acceptance')
mkdirSync(OUT, { recursive: true })
rmSync(join(OUT, 'work'), { recursive: true, force: true })
mkdirSync(join(OUT, 'work'), { recursive: true })

const results = []
function record(name, ok, detail) {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  —  ${detail}`)
}

/* ---------- 1. 批次审阅页 + 图片归一化/预览 ---------- */
{
  const work = join(OUT, 'work', 'batches')
  mkdirSync(work, { recursive: true })
  const src = join(work, 'material.png')
  await sharp({ create: { width: 3000, height: 1600, channels: 3, background: { r: 90, g: 40, b: 120 } } }).png().toFile(src)
  const beforeHash = await sha256File(src)
  const norm = await normalizeProviderImage(src, join(work, 'inputs'), 1920)
  const normMeta = await sharp(norm.path).metadata()
  record('图片归一化 EXIF+1920（原图哈希不变）', Math.max(normMeta.width ?? 0, normMeta.height ?? 0) === 1920 && (await sha256File(src)) === beforeHash, `${normMeta.width}x${normMeta.height}`)
  const prev = await makePreview(src, join(work, 'previews'), 1024)
  const prevMeta = await sharp(prev.path).metadata()
  record('image_preview ≤1024px', Math.max(prevMeta.width ?? 0, prevMeta.height ?? 0) === 1024, `${prevMeta.width}x${prevMeta.height}`)

  const manifest = {
    batch_id: 'acceptance-batch', duration: 8, ratio: '16:9', model: 'seedance2.5',
    materials: [{ path: src, hash: beforeHash }],
    prompts: [{ material: src, prompt: '夜晚未来城市霓虹街景，镜头从天空缓慢推向地面人群。' }],
  }
  const items = buildReviewItems(manifest, [{ material: src, preview: prev.path }])
  const html = buildReviewHtml(manifest, items)
  writeFileSync(join(OUT, 'batch-review.html'), html, 'utf8')
  record('批次审阅页生成（含预览+中文提示词）', items.length === 1 && html.includes('夜晚未来城市'), `review items=${items.length}`)
}

/* ---------- 4. 批量调度数学（40 张 / 10 并发） ---------- */
{
  const manifest = {
    groups: [
      { id: 'g1', prompt: '橘猫', candidates: 20, image_ratio: '1:1' },
      { id: 'g2', prompt: '未来城市', candidates: 20, image_ratio: '16:9' },
    ],
    concurrency: 10,
  }
  validateManifest(manifest)
  const plan = computeDeadline(manifest)
  const tasks = flattenTasks(manifest)
  const sheet = await buildContactSheetHtml(plan, manifest.groups, [
    { groupId: 'g1', slot: 1, path: 'D:/out/g1/g1-01.png' },
    { groupId: 'g2', slot: 3, path: 'D:/out/g2/g2-03.png' },
  ])
  writeFileSync(join(OUT, 'batch-contact-sheet.html'), sheet, 'utf8')
  record('批量 deadline 数学（ceil×90 + 并发）', plan.estimateSeconds === 370 && plan.deadlineSeconds === 370, `estimate=${plan.estimateSeconds}s deadline=${plan.deadlineSeconds}s tasks=${tasks.length}`)
  record('批量 job key 幂等', computeDeadline(manifest).jobKey === plan.jobKey, `jobKey=${plan.jobKey}`)
}

/* ---------- 5. GIF 端到端 ---------- */
{
  const work = join(OUT, 'work', 'gif')
  mkdirSync(work, { recursive: true })
  const ffmpeg = await resolveFfmpeg()
  const mp4 = join(work, 'clip.mp4')
  if (ffmpeg) {
    const { execFileSync } = await import('node:child_process')
    execFileSync(ffmpeg, ['-y', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=320x240:rate=10', '-pix_fmt', 'yuv420p', mp4], { stdio: 'ignore' })
    const gif = await videoToGif(mp4, join(work, 'out'), { ffmpegPath: ffmpeg, maxSizeMB: 10 })
    record('video_to_gif 端到端（双遍 palette）', gif.withinBudget && gif.sizeBytes > 0, `${gif.width}px@${gif.fps}fps ${Math.round(gif.sizeBytes / 1024)}KB attempts=${gif.attempts}`)
  } else {
    record('video_to_gif 端到端', false, '未找到 ffmpeg（FFMPEG_PATH/PATH/常见路径）')
  }
}

/* ---------- 报告 ---------- */
const passed = results.filter((r) => r.ok).length
const failed = results.filter((r) => !r.ok).length
writeFileSync(join(OUT, 'acceptance-report.json'), JSON.stringify({ generated_at: new Date().toISOString(), passed, failed, results }, null, 2), 'utf8')
console.log(`\n===== 验收结果：${passed} 通过 / ${failed} 失败 =====`)
console.log(`报告：${join(OUT, 'acceptance-report.json')}`)
console.log(`产物目录：${OUT}`)
process.exit(failed > 0 ? 1 : 0)
