const assert = require('node:assert/strict')
const { Context } = require('koishi')
const memory = require('@koishijs/plugin-database-memory').default
const mock = require('@koishijs/plugin-mock').default
const http = require('@koishijs/plugin-http').default
const plugin = require('../lib')
const { Monitor } = require('../lib/monitor')
const { dayStart } = require('../lib/model')

async function main() {
  const ctx = new Context({ prefix: '', autoAuthorize: 3 })
  ctx.plugin(memory)
  ctx.plugin(mock)
  ctx.plugin(http)
  ctx.plugin(require('@koishijs/plugin-help'))
  const config = plugin.Config({ apiKey: 'test-only' })
  ctx.plugin(plugin, config)
  await ctx.start()
  try {
    await ctx.mock.initUser('tester', 3)
    await ctx.mock.initChannel('test-channel')
    const client = ctx.mock.client('tester', 'test-channel')
    const reply = await client.receive('steam')
    assert.ok(reply.length)
    await client.shouldReply('steam rank 0', /1 到 90/)
    await client.shouldReply('steam list', /暂无监控/)
    await ctx.mock.initUser('member', 1)
    const member = ctx.mock.client('member', 'test-channel')
    const help = await member.receive('help steam')
    assert.match(help.join('\n'), /addid/)
    assert.doesNotMatch(help.join('\n'), /steam delid/)
    const normalHelp = (await client.receive('help steam')).join('\n')
    assert.doesNotMatch(normalHelp, /steam (clear-allids|delid|syncgames|alllist|allrank)/)
    assert.match(normalHelp, /steam rank/)
    assert.match(normalHelp, /steam price/)
    assert.match((await client.receive('help steam -H')).join('\n'), /steam clear-allids/)
    await ctx.mock.initUser('mod', 4)
    const mod = ctx.mock.client('mod', 'test-channel')
    assert.match((await mod.receive('help steam')).join('\n'), /steam allrank/)
    await member.shouldReply('steam addid', /用法|缺少/)
    const monitor = new Monitor(ctx, config)
    const now = 1700000000000
    const player = { steamid: '76561198000000000', name: 'Tester', state: 1, game: '10', gameName: 'Game A', avatar: '', lastOnline: now }
    await monitor.observe(player, now)
    assert.equal((await ctx.database.get('steam_record', {})).length, 0)
    await monitor.observe({ ...player, game: '', gameName: '' }, now + 60000)
    assert.equal((await ctx.database.get('steam_record', {})).length, 0)
    await monitor.observe(player, now + 120000)
    assert.equal((await ctx.database.get('steam_record', {})).length, 0)
    await monitor.observe({ ...player, game: '20', gameName: 'Game B' }, now + 300000)
    const records = await ctx.database.get('steam_record', {})
    assert.equal(records.length, 1)
    assert.equal(records[0].end - records[0].start, 300000)
    await monitor.observe({ ...player, game: '', gameName: '' }, now + 360000)
    await monitor.observe({ ...player, game: '', gameName: '' }, now + 541000)
    assert.equal((await ctx.database.get('steam_record', {})).length, 2)
    const st = (await ctx.database.get('steam_state', { steamid: player.steamid }))[0]
    assert.equal(st.next, now + 541000 + 60000)
    assert.equal(new Date(dayStart(now, 8) + 8 * 3600000).getUTCHours(), 0)
    await ctx.database.create('steam_group', { id: 'mock:owned', platform: 'mock', channel: 'owned', bot: 'test', enabled: true, owned: true, achievements: false })
    await ctx.database.create('steam_watch', { platform: 'mock', channel: 'owned', steamid: player.steamid })
    let library = [{ appid: '10', name: 'Game A', minutes: 0 }]
    let calls = 0
    const notifications = []
    monitor.api.owned = async () => { calls++; return library }
    monitor.notify = async (_group, message) => { notifications.push(message) }
    const idle = { ...player, game: '', gameName: '' }
    await monitor.observe(idle, now + 2000000)
    assert.equal(notifications.length, 0)
    library = []
    await monitor.observe(idle, now + 4000000)
    library = [{ appid: '10', name: 'Game A', minutes: 0 }]
    await monitor.observe(idle, now + 6000000)
    assert.equal(notifications.length, 0)
    library.push({ appid: '20', name: 'Game B', minutes: 0 })
    await monitor.observe(idle, now + 8000000)
    assert.equal(notifications.length, 1)
    const limitedAt = now + 10000000
    await ctx.database.upsert('steam_budget', [{ id: 'owned', day: dayStart(limitedAt, 8), calls: 3000 }])
    await monitor.observe(idle, limitedAt)
    assert.equal(calls, 4)
    await monitor.observe(idle, limitedAt + 86400000)
    assert.equal(calls, 5)
    // Given an unavailable destination, delivery must survive a monitor restart.
    const delivery = new Monitor(ctx, config)
    const destination = (await ctx.database.get('steam_group', { id: 'mock:owned' }))[0]
    await delivery.notify(destination, 'persistent delivery check')
    const queued = await ctx.database.get('steam_notification', {})
    assert.equal(queued.length, 1)
    assert.equal(queued[0].attempts, 1)
    // When the administrator disables that destination, stale retries must stop.
    await ctx.database.set('steam_group', { id: destination.id }, { enabled: false })
    await ctx.database.set('steam_notification', { id: queued[0].id }, { due: 0 })
    await new Monitor(ctx, config).deliver()
    assert.equal((await ctx.database.get('steam_notification', {})).length, 0)
    console.log('PASS: persistent failed delivery and disabled-channel retry cancellation')
    // Steam has no sandbox: substitute only its HTTP responses, drive real commands.
    const originalGet = ctx.http.get
    const searched = []
    ctx.http.get = async (url, options) => {
      if (url.endsWith('/storesearch/')) {
        searched.push(options.params.term)
        return { items: [{ id: 620, name: 'Portal 2' }, { id: 400, name: 'Portal' }] }
      }
      if (url.endsWith('/appdetails')) {
        const id = options.params.appids
        return { [id]: { success: true, data: { name: `Game ${id}`, is_free: true } } }
      }
      throw new Error('Unexpected HTTP request')
    }
    try {
      await member.shouldReply('steam price -g CS 2', /Game 730/)
      await member.shouldReply('steam price 老头环', /Game 1245620/)
      await member.shouldReply('steam price --game Portal 2', /1\. Portal 2/)
      await member.shouldReply('2', /Game 400/)
      await member.shouldReply('steam price -p Portal 2', /Game 620/)
      await member.shouldReply('steam price Portal', /1\. Portal[\s\S]*2\. Portal 2/)
      await member.shouldReply('steam price --game 730', /Game 730/)
      await member.shouldReply('steam price --game https://store.steampowered.com/app/620/', /Game 620/)
      assert.deepEqual(searched, ['Portal 2', 'Portal 2', 'Portal'])
    } finally { ctx.http.get = originalGet }
    console.log('PASS: game names, aliases, case/space normalization, candidates, AppIDs and links')
    // Chinese fuzzy search: storesearch is empty, the HTML fallback supplies candidates, relevance keeps the top three.
    const originalGetChinese = ctx.http.get
    ctx.http.get = async (url, options) => {
      if (url.endsWith('/storesearch/')) return { items: [] }
      if (url.includes('/search/?term=')) {
        return '<a data-ds-appid="444" href="#"><span class="title">无关游戏</span></a>' +
          '<a data-ds-appid="333" href="#"><span class="title">伊莉亚娜</span></a>' +
          '<a data-ds-appid="111" href="#"><span class="title">亚托莉我们挚爱的时光</span></a>' +
          '<a data-ds-appid="222" href="#"><span class="title">亚托莉</span></a>'
      }
      if (url.endsWith('/appdetails')) {
        const id = options.params.appids
        return { [id]: { success: true, data: { name: `Game ${id}`, is_free: true } } }
      }
      throw new Error('Unexpected HTTP request')
    }
    try {
      await member.shouldReply('steam price 亚托莉', /1\. 亚托莉\n2\. 亚托莉我们挚爱的时光\n3\. 伊莉亚娜/)
      await member.shouldReply('3', /Game 333/)
    } finally { ctx.http.get = originalGetChinese }
    console.log('PASS: chinese html fallback and relevance top-three selection')
    // Achievement viewing: bind a user, substitute the Steam achievements response, drive the command.
    await ctx.database.create('steam_watch', { platform: 'mock', channel: 'test-channel', steamid: '76561198000000001', owner: 'member', nickname: '' })
    const originalGet2 = ctx.http.get
    ctx.http.get = async (url) => {
      if (url.endsWith('/ISteamUserStats/GetPlayerAchievements/v1/')) {
        return { playerstats: { success: true, achievements: [
          { apiname: 'a1', name: '成就一', achieved: 1, unlocktime: 1700000000 },
          { apiname: 'a2', name: '成就二', achieved: 0, unlocktime: 0 },
          { apiname: 'a3', name: '成就三', achieved: 1, unlocktime: 1700000000 },
        ] } }
      }
      throw new Error('Unexpected HTTP request')
    }
    try {
      await member.shouldReply('steam achievements 730', /已解锁 2 \/ 3/)
      await member.shouldReply('steam achievements abc', /有效 AppID/)
    } finally { ctx.http.get = originalGet2 }
    console.log('PASS: achievements viewing (bound user, progress, invalid appid)')
    console.log('PASS: owned baseline, seven-day reappearance suppression, new acquisition, persisted budget and day reset')
    console.log('PASS: real Koishi commands, invalid input, empty list, baseline, false quit, game switch, delayed quit, polling and day boundary')
  } finally { await ctx.stop() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
