'use strict'
const { models } = require('./model')
const { Monitor } = require('./monitor')
const { commands } = require('./commands')
const { storeCommands } = require('./store')

exports.name = 'steam-status-monitor'
exports.Config = require('./config').Config
exports.inject = { required: ['database', 'http'], optional: ['puppeteer'] }
exports.usage = '群内 steam addid 好友码；权限 3 可用 steam migrate 导入本群旧绑定。每个 Key 每分钟最多请求一次，未缓存查询需要排队。'
exports.apply = (ctx, config) => {
    models(ctx)
    const monitor = new Monitor(ctx, config)
    commands(ctx, monitor)
    storeCommands(ctx, config)
    ctx.on('ready', () => {
        ctx.setInterval(() => monitor.tick(), 15000)
        void monitor.tick()
    })
}
