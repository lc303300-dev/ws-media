/**
 * `execFile` promise wrapper for CLI children (即梦画布 CLI、ffmpeg).
 *
 * Behavior matches `promisify(execFile)`: resolve `{ stdout, stderr }`, reject
 * with the exec error carrying `code`/`stdout`/`stderr`.
 *
 * 2026-12-03: 本模块曾额外维护一张挂在 `globalThis` 上的子进程登记表，
 * 供自建桌面壳在 shutdown 时主动终止残留 CLI 子进程。自建壳已移除，官方
 * DSH 桌面端自带退出期限（普通退出 3 s、应用内更新 10 s，超时 SIGTERM→SIGKILL），
 * 那套登记表不再有任何调用方，故一并删除；这里只保留纯粹的 exec 封装。
 *
 * 注意：每个 CLI 调用都自带 `timeout`，本身不会无限期挂起进程。
 *
 * @module dsh-media-plugins/shared/exec
 */

import { execFile, type ExecFileOptions } from 'node:child_process'

export function execFileTracked(
  binary: string,
  args: readonly string[],
  options: ExecFileOptions = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(binary, [...args], options, (error, stdout, stderr) => {
      if (error !== null) {
        const enriched = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string }
        enriched.stdout = stdout
        enriched.stderr = stderr
        reject(enriched)
        return
      }
      resolve({ stdout: String(stdout), stderr: String(stderr ?? '') })
    })
  })
}
