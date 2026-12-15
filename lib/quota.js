'use strict'
const { createHash } = require('node:crypto')
const { setTimeout: sleep } = require('node:timers/promises')

// 同一进程的多实例与热重载共享队列；持久库记录重启后的冷却时间。
const queues = globalThis[Symbol.for('koishi.steam-status-monitor.queues')] ??= new Map()

exports.schedule = async function schedule({ ctx, key, signal }, send) {
    const id = createHash('sha256').update(key.toLowerCase()).digest('hex')
    const queue = queues.get(id) ?? { tail: Promise.resolve(), until: 0, size: 0 }
    if (queue.size >= 10) throw new Error('Steam 查询排队已满，请稍后重试')
    queues.set(id, queue)
    queue.size++
    const task = queue.tail.then(async () => {
        signal.throwIfAborted()
        const [saved] = await ctx.database.get('steam_cooldown', { id })
        const until = Math.max(saved?.until ?? 0, queue.until)
        while (Date.now() < until) await sleep(until - Date.now(), undefined, { signal })
        signal.throwIfAborted()
        await ctx.database.upsert('steam_cooldown', [{ id, until: Date.now() + 60000 }])
        signal.throwIfAborted()
        queue.until = Date.now() + 60000
        try {
            return await send()
        } finally {
            await ctx.database.upsert('steam_cooldown', [{ id, until: queue.until }])
        }
    })
    queue.tail = task.then(() => undefined, () => undefined)
    try {
        return await task
    } finally {
        queue.size--
    }
}
