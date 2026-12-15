'use strict'
const assert = require('node:assert/strict')
const { App } = require('koishi')
const plugin = require('.')
const { Steam } = require('./lib/api')
const { Monitor } = require('./lib/monitor')
const { schedule } = require('./lib/quota')

async function check() {
    const { buildHtml } = require('./lib/render')
    const html = await buildHtml({ kind: 'list', data: Array(23).fill({ name: '<玩家>', state: 1 }) })
    assert.equal(html.match(/class="row"/g)?.length, 20)
    assert.match(html, /&lt;玩家&gt;/)
    assert.match(html, /另有 3 人/)
    const app = new App()
    const id = '76561198000000001'
    const calls = []
    app.set('http', { get: async url => {
        calls.push(url)
        if (url.includes('GetOwnedGames')) return { response: { games: [{ appid: 730, name: 'Example', playtime_forever: 90 }] } }
        return { response: { players: [{ steamid: id, personaname: 'Demo', personastate: 1 }] } }
    } })
    app.plugin(require('@koishijs/plugin-mock').default)
    app.plugin(require('@koishijs/plugin-database-memory').default)
    app.model.extend('SteamUser', { userId: 'string', userName: 'string', steamId: 'string', effectGroups: 'list' }, { primary: 'userId' })
    const config = { apiKey: 'mock', ownedNotify: false }
    const fork = app.plugin(plugin, config)
    await app.start()
    try {
        await app.mock.initUser('admin', 4)
        await app.mock.initChannel('100')
        const client = app.mock.client('admin', '100')
        const rows = [
            { userId: 'admin', userName: 'Test', steamId: id, effectGroups: ['100'] },
            { userId: 'other', userName: 'Other', steamId: '76561198000000002', effectGroups: ['200'] },
        ]
        await app.database.upsert('SteamUser', rows)
        await client.shouldReply('steam migrate', /新增 1/)
        await client.shouldReply('steam migrate', /新增 0，已有或冲突 1/)
        assert.deepEqual(await app.database.get('SteamUser', {}), rows)
        assert.deepEqual((await app.database.get('steam_watch', {})).map(w => [w.owner, w.steamid]), [['admin', id]])
        await client.shouldReply('steam openbox', /Demo/)
        await client.shouldReply('steam list', /Test/)
        assert.equal(calls.length, 1)
        const api = new Steam(app, 'library-test')
        await api.owned(id)
        await client.shouldReply('steam mygames', /Example/)
        assert.equal(calls.length, 2)
        await fork.dispose()
        app.plugin(plugin, config)
        await new Promise(resolve => setImmediate(resolve))
        await client.shouldReply('steam migrate', /新增 0/)
        const controller = new AbortController()
        const quota = { ctx: app, key: 'test-quota', signal: controller.signal }
        const start = Date.now()
        await schedule(quota, () => 1)
        const pending = schedule(quota, () => assert.fail('early request'))
        await new Promise(resolve => setImmediate(resolve))
        controller.abort()
        await assert.rejects(pending, { name: 'AbortError' })
        assert.ok((await app.database.get('steam_cooldown', {})).some(r => r.until >= start + 60000))
        const monitor = new Monitor(app, plugin.Config(config))
        const owners = []
        const source = { platform: 'mock', channelId: '100', event: { user: { id: 'other', avatar: 'wrong' } },
            bot: { getUser: async owner => { owners.push(owner); return { avatar: 'platform' } } } }
        const demo = monitor.withAvatar({ steamid: id, avatar: 'broken', game: '730' }, source)
        const images = { steam: 'data:image/png;base64,AA==', platform: 'data:image/png;base64,AQ==' }
        const card = await buildHtml({ kind: 'list', data: [demo, { ...demo, game: '', avatar: 'steam' }],
            fetchImage: url => url.endsWith('/730/header.jpg') ? 'data:image/png;base64,Ag==' : images[url] })
        assert.deepEqual(owners, ['admin'])
        assert.deepEqual([...card.matchAll(/<img .*?src="([^"]+)"/g)].map(m => m[1]), [images.platform, 'data:image/png;base64,Ag==', images.steam])
        const player = { steamid: '76561198000000003', name: 'Demo', state: 1, game: '730', gameName: 'Example' }
        const idle = { ...player, game: '', gameName: '' }
        await monitor.observe(player, start)
        await monitor.observe(idle, start + 60000)
        await monitor.observe(player, start + 120000)
        assert.equal((await app.database.get('steam_record', {})).length, 0)
        await monitor.observe(idle, start + 180000)
        await monitor.observe(idle, start + 360000)
        assert.equal((await app.database.get('steam_record', {}))[0].end, start + 180000)
        console.log('OK: migration, profile, cache, reload, cooldown, quit confirmation')
    } finally {
        await app.stop()
    }
}
check().catch(error => { console.error(error); process.exitCode = 1 })
