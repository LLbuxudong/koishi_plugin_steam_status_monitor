import { h, type Context, type Session } from 'koishi'
import type {} from '@koishijs/plugin-help'
import { groupId } from './model'
import type { Monitor } from './monitor'
import { render, renderList, renderRankCard, renderMyGamesCard, renderProfileCard, renderAchievements, type ListPlayerItem } from './render'

export function commands(ctx: Context, monitor: Monitor) {
  const admin = {
    authority: 3,
    hidden: true,
    handleError: (error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error)
      if (monitor.config.debug) ctx.logger('steam-status-monitor').error(error)
      return msg.includes('请') || msg.includes('未') || msg.includes('格式') || msg.includes('上限') || msg.includes('超')
        ? msg
        : `操作失败：${msg}`
    },
  }
  const member = {
    handleError: (error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error)
      if (monitor.config.debug) ctx.logger('steam-status-monitor').error(error)
      return msg.includes('请') || msg.includes('未') || msg.includes('格式') || msg.includes('绑定')
        ? msg
        : `查询失败：${msg}`
    },
  }
  async function group(session: Session) {
    if (!session.channelId || session.isDirect) throw new Error('请在群聊中使用')
    const id = groupId(session.platform, session.channelId)
    const existing = (await ctx.database.get('steam_group', { id }))[0]
    if (existing) return existing
    return ctx.database.create('steam_group', { id, platform: session.platform, channel: session.channelId, bot: session.selfId, enabled: true, achievements: true, owned: true, rank: false, lastRank: '' })
  }
  async function bound(session: Session, input?: string) {
    const trimmed = input?.trim()
    const mention = trimmed ? h.parse(trimmed).find(node => node.type === 'at') : undefined
    if (trimmed && !mention) return monitor.api.resolve(trimmed)
    const targetOwner = String(mention?.attrs.id ?? session.userId ?? '')
    const watches = await ctx.database.get('steam_watch', { platform: session.platform, owner: targetOwner })
    const inChannel = watches.find(w => w.channel === session.channelId) || watches[0]
    if (!inChannel) throw new Error('尚未绑定 SteamID，请先使用 steam addid <好友码> 进行绑定')
    return inChannel.steamid
  }
  ctx.command('steam', 'Steam 状态监控').usage('help steam 查看常用命令 价格选项：steam price ').action(() => '使用 help steam 查看常用命令；help steam -H 查看隐藏管理命令。')
  ctx.command('steam.addid <input:string> [nickname:text]', '添加 ID[,ID] 监控；可附备注或 @用户', { ...admin, authority: 1, hidden: false }).action(async ({ session }, input, nickname) => {
    if (!session || !input) return '用法：steam addid 好友码或资料链接 [备注]'
    const target = await group(session)
    const rawTokens = input.split(/[,，]/).map(v => v.trim()).filter(Boolean)
    if (!rawTokens.length) return '请输入有效的好友码（如 123456789）、SteamID64 或资料链接'
    const ids: string[] = []
    for (const raw of rawTokens) {
      try {
        ids.push(await monitor.api.resolve(raw))
      } catch {
        return `Steam 好友码或账号格式错误：“${raw}”，请输入纯数字好友码（如 123456789）、SteamID64 或资料链接`
      }
    }
    const maxGroupLimit = target.maxSize && target.maxSize > 0 ? target.maxSize : monitor.config.maxGroupSize
    const existing = await ctx.database.get('steam_watch', { platform: target.platform, channel: target.channel })
    if (new Set([...existing.map(watch => watch.steamid), ...ids]).size > maxGroupLimit) {
      return `超过本群监控人数上限（当前上限 ${maxGroupLimit} 人）`
    }
    const players = await monitor.api.players(ids)
    if (players.length !== new Set(ids).size) return '有 Steam 好友码或账号无法查询，请确认账号公开且存在'
    const mention = h.parse(nickname ?? '').find(node => node.type === 'at')
    for (const steamid of ids) {
      await ctx.database.upsert('steam_watch', [{ platform: target.platform, channel: target.channel, bot: target.bot, steamid, owner: String(mention?.attrs.id ?? session.userId ?? ''), nickname: nickname ?? '' }], ['platform', 'channel', 'steamid'])
    }
    await ctx.database.set('steam_group', { id: target.id }, { enabled: true })
    return `已添加 ${ids.length} 个监控；首次采集建立基线，不发送历史通知`
  })
  ctx.command('steam.delid <input:string>', '删除本群监控', admin).action(async ({ session }, input) => {
    if (!session || !input) return '用法：steam delid SteamID'
    const target = await group(session)
    await ctx.database.remove('steam_watch', { platform: target.platform, channel: target.channel, steamid: await monitor.api.resolve(input) })
    return '已删除本群监控'
  })
  for (const [name, field, value] of [
    ['on', 'enabled', true], ['off', 'enabled', false], ['achievement_on', 'achievements', true], ['achievement_off', 'achievements', false],
    ['owned_on', 'owned', true], ['owned_off', 'owned', false], ['rank_on', 'rank', true], ['rank_off', 'rank', false],
  ] as const) ctx.command(`steam.${name}`, '切换本群功能', admin).action(async ({ session }) => {
    if (!session) return
    const target = await group(session)
    await ctx.database.set('steam_group', { id: target.id }, { [field]: value })
    return `已${value ? '开启' : '关闭'} ${field}`
  })
  for (const name of ['list', 'alllist']) ctx.command(`steam.${name}`, '查询监控状态', name === 'alllist' ? { ...admin, authority: 4 } : member).action(async ({ session }) => {
    if (!session) return
    const isCross = name === 'alllist'
    if (isCross && !monitor.config.allowCrossGroupInspect && ((session.user as { authority?: number })?.authority ?? 1) < 4) {
      return '权限不足：跨群查看全体绑定用户需要权限等级 4 以上，或在 WebUI 插件设置中开启“允许跨群查看”'
    }
    const watches = await ctx.database.get('steam_watch', isCross ? {} : { platform: session.platform, channel: session.channelId ?? '' })
    if (!watches.length) return renderList(ctx, [], monitor.config.image)
    const players = await monitor.api.players(watches.map(watch => watch.steamid))
    const states = await ctx.database.get('steam_state', { steamid: players.map(p => p.steamid) })
    const startedBy = new Map(states.map(s => [s.steamid, s.started]))
    const items: ListPlayerItem[] = players.map(p => {
      const match = watches.find(w => w.steamid === p.steamid)
      return {
        ...p,
        nickname: match?.nickname,
        started: startedBy.get(p.steamid)
      }
    })
    const statusWeight = (p: ListPlayerItem) => {
      if (p.game) return 0 // 游戏中
      if (p.state > 0) return 1 // 在线
      return 2 // 离线
    }
    items.sort((a, b) => {
      const wa = statusWeight(a)
      const wb = statusWeight(b)
      if (wa !== wb) return wa - wb
      if (wa === 0 && a.started && b.started) return b.started - a.started
      return a.name.localeCompare(b.name, 'zh-CN')
    })
    return renderList(ctx, items, monitor.config.image)
  })
  for (const name of ['rank', 'allrank']) ctx.command(`steam.${name} [days:number]`, '游玩排行榜 [天数]，默认今天', name === 'allrank' ? { ...admin, authority: 4, hidden: false } : member).action(async ({ session }, days = 1) => {
    if (!session) return
    const isCross = name === 'allrank'
    if (isCross && !monitor.config.allowCrossGroupInspect && ((session.user as { authority?: number })?.authority ?? 1) < 4) {
      return '权限不足：跨群查看全局排行榜需要权限等级 4 以上，或在 WebUI 插件设置中开启“允许跨群查看”'
    }
    if (!Number.isInteger(days) || days < 1 || days > 90) return '天数必须为 1 到 90 的整数'
    const target = isCross ? undefined : groupId(session.platform, session.channelId ?? '')
    const items = await monitor.rankData(target, days)
    const title = isCross ? `全局 Steam 游玩排行榜（最近 ${days} 天）` : `本群 Steam 游玩排行榜（最近 ${days} 天）`
    return renderRankCard(ctx, title, items, monitor.config.image)
  })
  ctx.command('steam.mygames [input:string]', '查询游戏库', member).action(async ({ session }, input) => {
    if (!session) return
    const id = await bound(session, input)
    const [games, player] = await Promise.all([
      monitor.api.owned(id),
      monitor.api.players([id]).then(res => res[0])
    ])
    return renderMyGamesCard(ctx, games, monitor.config.image, player ? {
      name: player.name,
      avatar: player.avatar,
      steamid: id
    } : undefined)
  })
  ctx.command('steam.openbox [input:string]', '查询公开 Steam 资料', member).alias('steamwho', '在干嘛').action(async ({ session }, input) => {
    if (!session) return
    const id = await bound(session, input)
    const player = (await monitor.api.players([id]))[0]
    return player ? renderProfileCard(ctx, player, monitor.config.image) : '未找到用户'
  })
  ctx.command('steam.achievements [appid:string]', '查看本账号指定游戏的成就', member).action(async ({ session }, appid) => {
    if (!session) return
    const id = await bound(session)
    const state = (await ctx.database.get('steam_state', { steamid: id }))[0]
    const gameId = appid?.trim()
    if (gameId && !/^\d+$/.test(gameId)) return '请输入有效 AppID（如 730）'
    const target = gameId || state?.game
    if (!target) return '你当前未在游戏中，请指定 AppID：steam achievements <AppID>'
    const achievements = await monitor.api.achievements(id, target)
    const gameName = state?.game === target ? state.gameName : `AppID ${target}`
    return renderAchievements(ctx, state?.name ?? id, gameName, achievements, monitor.config.image)
  })
  ctx.command('steam.syncgames', '下轮重新检测本群游戏库', admin).action(async ({ session }) => {
    if (!session) return
    const target = await group(session)
    const watches = await ctx.database.get('steam_watch', { platform: target.platform, channel: target.channel })
    if (watches.length) await ctx.database.set('steam_state', { steamid: watches.map(watch => watch.steamid) }, { ownedAt: 0, next: 0 })
    return '已安排检测，首次同步只建立基线'
  })
  for (const [name, kind] of [['BL', 'game'], ['achievement_blacklist', 'achievement']] as const) {
    ctx.command(`steam.${name} [action:string] [appid:string]`, '黑名单 list/add/del', admin).action(async (_, action = 'list', appid) => {
      if (action === 'list') return (await ctx.database.get('steam_block', { kind })).map(row => row.value).join('\n') || '黑名单为空'
      if (!appid || !/^\d+$/.test(appid)) return '请输入有效 AppID'
      if (action === 'add') await ctx.database.upsert('steam_block', [{ id: `${kind}:${appid}`, kind, value: appid }])
      else if (action === 'del') await ctx.database.remove('steam_block', { id: `${kind}:${appid}` })
      else return '用法：list / add AppID / del AppID'
      return '黑名单已更新'
    })
  }
  ctx.command('steam.config', '查看非敏感配置', admin).action(() => `轮询间隔: ${monitor.config.interval > 0 ? Math.max(monitor.config.interval, 10) : 60} 秒\n结束确认: ${monitor.config.quitDelay} 秒\n群人数上限: ${monitor.config.maxGroupSize}\n请在 Koishi 插件配置页修改设置。`)
  ctx.command('steam.set', '配置入口', admin).action(() => '请在 Koishi 控制台的 steam-status-monitor 配置页修改设置；不在聊天中接收或显示 API Key。')
  ctx.command('steam.rs', '立即安排重新采集，不清空历史', admin).action(async () => {
    await ctx.database.set('steam_state', {}, { next: 0 })
    await monitor.tick()
    return '已执行重新采集'
  })
  ctx.command('steam.push_group <channel:string>', '将当前群监控复制到同平台目标频道', admin).action(async ({ session }, channel) => {
    if (!session || !channel) return '用法：steam push_group 频道ID'
    const source = await group(session)
    const id = groupId(session.platform, channel)
    const watches = await ctx.database.get('steam_watch', { platform: source.platform, channel: source.channel })
    const existing = await ctx.database.get('steam_watch', { platform: source.platform, channel })
    if (new Set([...existing, ...watches].map(item => item.steamid)).size > monitor.config.maxGroupSize) return '目标群超过监控人数上限'
    await ctx.database.upsert('steam_group', [{ ...source, id, channel }])
    for (const watch of watches) await ctx.database.upsert('steam_watch', [{ platform: watch.platform, channel, bot: session.selfId, steamid: watch.steamid, owner: watch.owner, nickname: watch.nickname }], ['platform', 'channel', 'steamid'])
    return '已复制订阅；机器人必须能够向目标频道发送消息'
  })
  ctx.command('steam.delpush_group <channel:string>', '停止同平台目标频道推送', admin).action(async ({ session }, channel) => {
    if (!session || !channel) return '请输入频道ID'
    await ctx.database.set('steam_group', { id: groupId(session.platform, channel) }, { enabled: false })
    return '已停止目标频道推送'
  })
  ctx.command('steam.clear_allids <confirm:string>', '清空全部监控，历史保留', admin).action(async (_, confirm) => {
    if (confirm !== 'confirm') return '用法：steam clear_allids confirm'
    await ctx.database.remove('steam_watch', {})
    return '全部监控已清空，历史记录保留'
  })
  ctx.command('steam.clear_groupids <confirm:string>', '清空本群监控，须输入 confirm', admin).action(async ({ session }, confirm) => {
    if (!session || confirm !== 'confirm') return '用法：steam clear_groupids confirm'
    const target = await group(session)
    await ctx.database.remove('steam_watch', { platform: target.platform, channel: target.channel })
    return '本群监控已清空，历史记录保留'
  })
}
