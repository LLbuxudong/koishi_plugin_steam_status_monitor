import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, readdir, stat, unlink } from 'node:fs/promises'
import { extname, join } from 'node:path'
import type { Context } from 'koishi'

// 图片缓存：最多 100 张，保留一周。游戏缩略图和头像体积小、变化少，本地缓存可避免每次渲染都回源 Steam CDN。
const MAX_IMAGES = 100
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

function cacheDir(ctx: Context): string {
  return join(ctx.baseDir, 'cache', 'steam-images')
}

function cachePath(ctx: Context, url: string): string {
  const hash = createHash('sha1').update(url).digest('hex')
  const ext = /\.(jpe?g|png|webp|gif)$/i.test(url) ? extname(url).toLowerCase() : '.jpg'
  return join(cacheDir(ctx), hash + ext)
}

function mimeType(url: string): string {
  if (/\.png$/i.test(url)) return 'image/png'
  if (/\.webp$/i.test(url)) return 'image/webp'
  if (/\.gif$/i.test(url)) return 'image/gif'
  return 'image/jpeg'
}

async function prune(ctx: Context): Promise<void> {
  try {
    const dir = cacheDir(ctx)
    const now = Date.now()
    const kept: { path: string; mtime: number }[] = []
    for (const name of await readdir(dir)) {
      const path = join(dir, name)
      const info = await stat(path)
      if (now - info.mtimeMs > MAX_AGE_MS) await unlink(path).catch(() => {})
      else kept.push({ path, mtime: info.mtimeMs })
    }
    kept.sort((a, b) => b.mtime - a.mtime)
    for (const item of kept.slice(MAX_IMAGES)) await unlink(item.path).catch(() => {})
  } catch {
    // 缓存目录可能不存在或不可写，忽略清理失败
  }
}

// 拉取远程图片并返回可直接内嵌到 HTML 的 data URI；失败时回退为原始 URL 由浏览器直接加载。
export async function fetchImage(ctx: Context, url: string): Promise<string> {
  if (!/^https?:\/\//.test(url)) return url
  try {
    const file = cachePath(ctx, url)
    try {
      const info = await stat(file)
      if (Date.now() - info.mtimeMs < MAX_AGE_MS) {
        return `data:${mimeType(url)};base64,${(await readFile(file)).toString('base64')}`
      }
    } catch {
      // 未命中缓存
    }
    const data = await ctx.http.get(url, { responseType: 'arraybuffer' as const, timeout: 10000 })
    const buf = Buffer.from(data)
    await mkdir(cacheDir(ctx), { recursive: true })
    await writeFile(file, buf)
    await prune(ctx)
    return `data:${mimeType(url)};base64,${buf.toString('base64')}`
  } catch {
    return url
  }
}
