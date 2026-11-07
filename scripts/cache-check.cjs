const assert = require('node:assert/strict')
const os = require('node:os')
const path = require('node:path')
const fs = require('node:fs')
const { Context } = require('koishi')

async function main() {
  const ctx = new Context()
  ctx.plugin(require('@koishijs/plugin-http').default)
  ctx.baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'steam-cache-'))
  await ctx.start()
  try {
    const { fetchImage } = require('../lib/cache')
    let calls = 0
    const bytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]
    ctx.http.get = async () => { calls++; return Uint8Array.from(bytes).buffer }
    const url = 'https://example.com/header.jpg'
    const first = await fetchImage(ctx, url)
    const second = await fetchImage(ctx, url)
    assert.equal(calls, 1, 'second fetch must be served from cache without network')
    assert.match(first, /^data:image\/jpeg;base64,/, 'data URI prefix')
    assert.equal(first, second, 'cached and first fetch identical')
    const dir = path.join(ctx.baseDir, 'cache', 'steam-images')
    assert.ok(fs.existsSync(dir), 'cache directory created')
    assert.equal(fs.readdirSync(dir).length, 1, 'exactly one cached file')
    ctx.http.get = async () => { throw new Error('boom') }
    assert.equal(await fetchImage(ctx, 'https://example.com/miss.jpg'), 'https://example.com/miss.jpg', 'network failure falls back to original URL')
    console.log('PASS: image cache hit, persistence and failure fallback')
    process.exit(0)
  } finally {
    try { await ctx.stop() } catch {}
    fs.rmSync(ctx.baseDir, { recursive: true, force: true })
  }
}
main().catch(error => { console.error(error); process.exit(1) })
