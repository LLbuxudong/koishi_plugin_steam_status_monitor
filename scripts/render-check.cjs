const assert = require('node:assert/strict')
const { Context, h } = require('koishi')
const puppeteer = require('koishi-plugin-puppeteer').default
const { render } = require('../lib/render')

async function main() {
  const ctx = new Context()
  ctx.plugin(require('@koishijs/plugin-database-memory').default)
  ctx.plugin(require('@koishijs/plugin-mock').default)
  ctx.plugin(require('@koishijs/plugin-http').default)
  ctx.plugin(puppeteer, puppeteer.Config({ headless: true }))
  await ctx.start()
  try {
    const { models } = require('../lib/model')
    const { commands } = require('../lib/commands')
    const { Monitor } = require('../lib/monitor')
    const { Config } = require('../lib')
    models(ctx)
    const monitor = new Monitor(ctx, Config({ apiKey: 'test-only', image: true }))
    monitor.api.players = async () => [{ steamid: '76561198000000000', name: '测试玩家', state: 1, game: '620', gameName: 'Portal 2', avatar: '', lastOnline: 0 }]
    commands(ctx, monitor)
    await ctx.mock.initUser('renderer', 5)
    await ctx.mock.initChannel('render-channel')
    const client = ctx.mock.client('renderer', 'render-channel')
    for (const command of ['steam list', 'steam alllist']) {
      const replies = await client.receive(command)
      assert.ok(replies.some(reply => h.parse(reply).some(node => node.type === 'img')), command + ' empty list image')
    }
    await ctx.database.create('steam_watch', { platform: 'mock', channel: 'render-channel', steamid: '76561198000000000', nickname: '群友' })
    for (const command of ['steam list', 'steam alllist']) {
      const replies = await client.receive(command)
      assert.ok(replies.some(reply => h.parse(reply).some(node => node.type === 'img')), command + ' populated list image')
    }
    // Test rank, mygames, openbox image cards
    monitor.api.owned = async () => [{ appid: '620', name: 'Portal 2', minutes: 1200 }]
    const rankReplies = await client.receive('steam rank')
    assert.ok(rankReplies.some(reply => h.parse(reply).some(node => node.type === 'img')), 'steam rank image card')
    const mygamesReplies = await client.receive('steam mygames 76561198000000000')
    assert.ok(mygamesReplies.some(reply => h.parse(reply).some(node => node.type === 'img')), 'steam mygames image card')
    const openboxReplies = await client.receive('steam openbox 76561198000000000')
    assert.ok(openboxReplies.some(reply => h.parse(reply).some(node => node.type === 'img')), 'steam openbox image card')
    const { friendCode } = require('../lib/api')
    assert.equal(friendCode('76561198000000000'), '39734272')
    const baseline = (await ctx.puppeteer.browser.pages()).length
    const message = await render(ctx, 'Steam 图片测试\n中文游戏名 <Portal> & 成就\n' + '游玩记录\n'.repeat(50), true)
    const image = h.parse(message).find(node => node.type === 'img')
    assert.ok(image)
    assert.match(image.attrs.src, /^data:image\/png;base64,/)
    const png = Buffer.from(image.attrs.src.split(',')[1], 'base64')
    assert.equal(png.subarray(1, 4).toString(), 'PNG')
    assert.ok(png.readUInt32BE(20) > 768, 'long cards must not be clipped to viewport')
    assert.equal((await ctx.puppeteer.browser.pages()).length, baseline, 'render page must be closed')
    console.log('PASS: real Puppeteer PNG, Chinese/escaped content, long card and page cleanup')
    process.exit(0)
  } finally {
    try { await ctx.stop() } catch {}
  }
}
main().catch(error => { console.error(error); process.exit(1) })
