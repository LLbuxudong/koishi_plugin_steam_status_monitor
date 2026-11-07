import { type Context } from 'koishi'
import { render, formatPlaytime, type NoticeExtra } from './render'
import { Steam, type Player } from './api'
import type { Config } from './config'
import { dayStart, rankDayStart, groupId, type State, type Group } from './model'

export class Monitor {
  readonly api: Steam
  private running = false
  private disposed = false
  constructor(readonly ctx: Context, readonly config: Config) {
    this.api = new Steam(ctx, config.apiKey)
    ctx.on('dispose', () => { this.disposed = true })
  }

  async notify(group: Group, message: string, extra?: NoticeExtra) {
    const hour = new Date(Date.now() + this.config.timezone * 3600000).getUTCHours()
    const start = group.quietStart !== undefined ? group.quietStart : this.config.quietStart
    const end = group.quietEnd !== undefined ? group.quietEnd : this.config.quietEnd
    if (start !== end && (start < end ? hour >= start && hour < end : hour >= start || hour < end)) return
    if (this.disposed) return
    const payload = extra ? JSON.stringify({ message, extra }) : message
    await this.ctx.database.create('steam_notification', { channel: group.id, message: payload, due: Date.now(), attempts: 0 })
    await this.deliver()
  }

  private delivering = false
  async deliver() {
    if (this.delivering || this.disposed) return
    this.delivering = true
    try {
      for (const row of await this.ctx.database.get('steam_notification', { due: { $lte: Date.now() } })) {
        const group = (await this.ctx.database.get('steam_group', { id: row.channel, enabled: true }))[0]
        if (!group) {
          await this.ctx.database.remove('steam_notification', { id: row.id })
          continue
        }
        const bot = this.ctx.bots.find(bot => bot.platform === group.platform && bot.selfId === group.bot)
        try {
          if (!bot?.isActive) throw new Error('Bot offline')
          const useImage = group.image ?? this.config.image
          let text = row.message
          let extra: NoticeExtra | undefined
          if (row.message.startsWith('{') && row.message.endsWith('}')) {
            try {
              const parsed = JSON.parse(row.message) as { message: string; extra?: NoticeExtra }
              text = parsed.message
              extra = parsed.extra
            } catch {}
          }
          await bot.sendMessage(group.channel, await render(this.ctx, text, useImage, extra))
          await this.ctx.database.remove('steam_notification', { id: row.id })
        } catch {
          await this.ctx.database.set('steam_notification', { id: row.id }, { attempts: row.attempts + 1, due: Date.now() + Math.min(3600000, 60000 * 2 ** Math.min(row.attempts, 6)) })
          this.ctx.logger('steam-status-monitor').warn('Steam 通知暂未送达，已保留重试，频道 %s', group.id)
        }
      }
    } finally { this.delivering = false }
  }

  async targets(id: string) {
    const watches = await this.ctx.database.get('steam_watch', { steamid: id })
    const keys = watches.map(watch => groupId(watch.platform, watch.channel))
    if (!keys.length) return []
    return this.ctx.database.get('steam_group', { id: keys, enabled: true })
  }

  async todayPlaytime(steamid: string, game: string, now: number): Promise<number> {
    const day = dayStart(now, this.config.timezone)
    const dayEnd = day + 86400000
    const records = await this.ctx.database.get('steam_record', { steamid, game, end: { $gt: day } })
    return records.reduce((sum, row) => sum + Math.max(0, Math.min(row.end, dayEnd) - Math.max(row.start, day)), 0)
  }

  async finish(state: State, end: number, avatar?: string) {
    const groups = await this.targets(state.steamid)
    if (state.achievementGame === state.game && this.config.achievementNotify && groups.some(group => group.achievements)) {
      await this.ctx.database.upsert('steam_final_achievement', [{ id: `${state.steamid}:${state.game}`, steamid: state.steamid, game: state.game, name: state.gameName, player: state.name, baseline: state.achievements, due: end + 300000 }])
    }
    const blocked = await this.ctx.database.get('steam_block', { kind: 'game', value: state.game })
    if (!blocked.length) {
      const sessionMs = Math.max(0, end - state.started)
      const day = dayStart(end, this.config.timezone)
      const dayEnd = day + 86400000
      const sessionTodayMs = Math.max(0, Math.min(end, dayEnd) - Math.max(state.started, day))
      const todayMs = await this.todayPlaytime(state.steamid, state.game, end) + sessionTodayMs
      for (const group of groups) {
        await this.notify(group, `${state.name} 结束游戏 ${state.gameName}\n本次游玩 ${formatPlaytime(sessionMs)}\n今日该游戏 ${formatPlaytime(todayMs)}`, {
          avatar,
          gameAppid: state.game,
          gameName: state.gameName
        })
      }
    }
    await this.ctx.database.create('steam_record', { steamid: state.steamid, game: state.game, name: state.gameName, start: state.started, end, channels: groups.map(group => group.id) })
  }

  async observe(player: Player, now: number) {
    const previous = (await this.ctx.database.get('steam_state', { steamid: player.steamid }))[0]
    const state: State = previous ?? { steamid: player.steamid, name: player.name, state: player.state, game: player.game, gameName: player.gameName, started: now, pending: 0, next: 0, seen: 0, owned: [], ownedReady: false, ownedAt: 0, achievements: [], achievementGame: '', achievementAt: 0 }
    const groups = await this.targets(player.steamid)
    if (previous) {
      if (state.game && player.game !== state.game) {
        if (player.game || (state.pending && now - state.pending >= this.config.quitDelay * 1000)) {
          await this.finish(state, state.pending || now, player.avatar)
          state.game = ''
          state.gameName = ''
          state.pending = 0
        } else if (!state.pending) state.pending = now
      }
      if (player.game && !state.game) {
        state.game = player.game
        state.gameName = player.gameName
        state.started = now
        state.achievementGame = ''
        state.achievements = []
        state.achievementAt = 0
        const blocked = await this.ctx.database.get('steam_block', { kind: 'game', value: player.game })
        if (!blocked.length) {
          for (const group of groups) {
            await this.notify(group, `${player.name} 开始游戏 ${player.gameName}\nAppID: ${player.game}`, {
              avatar: player.avatar,
              gameAppid: player.game,
              gameName: player.gameName
            })
          }
        }
      }
      if (player.game === state.game) state.pending = 0
      if (this.config.notifyPresence && (state.state > 0) !== (player.state > 0) && !player.game) {
        for (const group of groups) await this.notify(group, `${player.name} ${player.state > 0 ? '上线' : '离线'}`)
      }
    }
    state.name = player.name
    state.state = player.state
    state.seen = now
    const interval = this.config.interval > 0 ? Math.max(this.config.interval, 10) : 60
    state.next = now + (state.pending ? 15000 : interval * 1000)
    await this.ctx.database.upsert('steam_state', [state])
    if (this.config.ownedNotify && groups.some(group => group.owned) && now - state.ownedAt >= this.config.ownedInterval * 1000) {
      try {
        const day = dayStart(now, this.config.timezone)
        const budget = (await this.ctx.database.get('steam_budget', { id: 'owned' }))[0]
        const calls = budget?.day === day ? budget.calls : 0
        if (calls < 3000) {
        await this.ctx.database.upsert('steam_budget', [{ id: 'owned', day, calls: calls + 1 }])
        const games = await this.api.owned(player.steamid)
        const grace = await this.ctx.database.get('steam_owned_grace', { steamid: player.steamid })
        const blocked = await this.ctx.database.get('steam_block', { kind: 'game' })
        const fresh = games.filter(game => !state.owned.includes(game.appid) && !grace.some(row => row.game === game.appid && now - row.removed <= 7 * 86400000) && !blocked.some(row => row.value === game.appid))
        for (const game of state.owned.filter(id => !games.some(game => game.appid === id))) {
          await this.ctx.database.upsert('steam_owned_grace', [{ id: `${player.steamid}:${game}`, steamid: player.steamid, game, removed: now }])
        }
        await this.ctx.database.remove('steam_owned_grace', { steamid: player.steamid, removed: { $lt: now - 14 * 86400000 } })
        if (state.ownedReady && fresh.length) for (const group of groups.filter(group => group.owned)) {
          await this.notify(group, `${player.name} 新入库 ${fresh.length} 款游戏\n${fresh.map(game => game.name).join('\n')}`)
        }
        await this.ctx.database.set('steam_state', { steamid: player.steamid }, { owned: games.map(game => game.appid), ownedReady: true, ownedAt: now })
        }
      } catch { await this.ctx.database.set('steam_state', { steamid: player.steamid }, { ownedAt: now }) }
    }
    if (player.game && this.config.achievementNotify && groups.some(group => group.achievements) && (!state.achievementAt || now - state.achievementAt >= 1200000)) {
      const blocked = await this.ctx.database.get('steam_block', { kind: 'achievement', value: player.game })
      if (blocked.length) return
      try {
        const achievements = await this.api.achievements(player.steamid, player.game)
        const unlocked = achievements.filter(item => item.unlocked)
        const fresh = unlocked.filter(item => !state.achievements.includes(item.id))
        if (state.achievementGame === player.game && fresh.length) for (const group of groups.filter(group => group.achievements)) {
          await this.notify(group, `${player.name} 在 ${player.gameName} 解锁成就\n${fresh.map(item => item.name).join('\n')}\n进度 ${unlocked.length}/${achievements.length}`)
        }
        await this.ctx.database.set('steam_state', { steamid: player.steamid }, { achievements: unlocked.map(item => item.id), achievementGame: player.game, achievementAt: now })
      } catch { await this.ctx.database.set('steam_state', { steamid: player.steamid }, { achievementAt: now }) }
    }
  }

  async rankData(channel: string | undefined, days = 1, end = Date.now()): Promise<Array<{ steamid: string; name: string; minutes: number }>> {
    const start = rankDayStart(end, this.config.timezone) - (days - 1) * 86400000
    const rows = await this.ctx.database.get('steam_record', { end: { $gt: start }, start: { $lt: end } })
    const totals = new Map<string, number>()
    for (const row of rows) {
      if (channel && !row.channels.includes(channel)) continue
      const minutes = Math.max(0, Math.min(row.end, end) - Math.max(row.start, start)) / 60000
      totals.set(row.steamid, (totals.get(row.steamid) ?? 0) + minutes)
    }
    const names = await this.ctx.database.get('steam_state', {})
    return [...totals].sort((a, b) => b[1] - a[1]).map(([id, minutes]) => ({
      steamid: id,
      name: names.find(item => item.steamid === id)?.name || id,
      minutes: Math.round(minutes)
    }))
  }

  async rank(channel: string | undefined, days = 1, end = Date.now()) {
    const items = await this.rankData(channel, days, end)
    return items.map((item, index) => `${index + 1}. ${item.name}: ${item.minutes} 分钟`).join('\n') || '暂无已结算游玩记录'
  }

  async tick() {
    if (this.running || this.disposed) return
    this.running = true
    try {
      const now = Date.now()
      await this.deliver()
      for (const job of await this.ctx.database.get('steam_final_achievement', { due: { $lte: now } })) {
        try {
          const blocked = await this.ctx.database.get('steam_block', { kind: 'achievement', value: job.game })
          if (!blocked.length) {
            const fresh = (await this.api.achievements(job.steamid, job.game)).filter(item => item.unlocked && !job.baseline.includes(item.id))
            if (fresh.length && this.config.achievementNotify) for (const group of (await this.targets(job.steamid)).filter(group => group.achievements)) {
              await this.notify(group, `${job.player} 在 ${job.name} 解锁成就（结束后同步）\n${fresh.map(item => item.name).join('\n')}`)
            }
          }
          await this.ctx.database.remove('steam_final_achievement', { id: job.id })
        } catch { await this.ctx.database.set('steam_final_achievement', { id: job.id }, { due: now + 1200000 }) }
      }
      const groups = await this.ctx.database.get('steam_group', { enabled: true })
      const watches = await this.ctx.database.get('steam_watch', {})
      const states = await this.ctx.database.get('steam_state', {})
      const ids = [...new Set(watches.filter(watch => groups.some(group => group.id === groupId(watch.platform, watch.channel))).map(watch => watch.steamid))]
        .filter(id => (states.find(state => state.steamid === id)?.next ?? 0) <= now)
      if (ids.length) for (const player of await this.api.players(ids)) {
        if (this.disposed) return
        await this.observe(player, now)
      }
      const date = new Date(now + this.config.timezone * 3600000)
      const key = date.toISOString().slice(0, 10)
      for (const group of groups.filter(group => group.rank && group.lastRank !== key && date.getUTCHours() >= this.config.rankHour)) {
        await this.notify(group, `昨日 Steam 排行榜\n${await this.rank(group.id, 1, rankDayStart(now, this.config.timezone) - 1)}`)
        await this.ctx.database.set('steam_group', { id: group.id }, { lastRank: key })
      }
    } catch { this.ctx.logger('steam-status-monitor').warn('Steam 轮询失败，本轮已终止，将在下一轮重试') }
    finally { this.running = false }
  }
}
