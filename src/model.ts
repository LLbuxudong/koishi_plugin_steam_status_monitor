import type { Context } from 'koishi'

export interface Watch {
  id: number; platform: string; channel: string; bot: string; steamid: string; owner: string; nickname: string
}
export interface Group {
  id: string; platform: string; channel: string; bot: string; enabled: boolean; achievements: boolean; owned: boolean; rank: boolean; lastRank: string
  maxSize?: number; quietStart?: number; quietEnd?: number; notifyPresence?: boolean; image?: boolean
}
export interface State {
  steamid: string; name: string; game: string; gameName: string; state: number; started: number; pending: number; next: number; seen: number
  owned: string[]; ownedReady: boolean; ownedAt: number; achievements: string[]; achievementGame: string; achievementAt: number
}
export interface RecordRow {
  id: number; steamid: string; game: string; name: string; start: number; end: number; channels: string[]
}
export interface Block { id: string; kind: string; value: string }
export interface FinalAchievement { id: string; steamid: string; game: string; name: string; player: string; baseline: string[]; due: number }
declare module 'koishi' {
  interface Tables {
    steam_watch: Watch
    steam_group: Group
    steam_state: State
    steam_record: RecordRow
    steam_block: Block
    steam_final_achievement: FinalAchievement
    steam_owned_grace: { id: string; steamid: string; game: string; removed: number }
    steam_budget: { id: string; day: number; calls: number }
    steam_notification: { id: number; channel: string; message: string; due: number; attempts: number }
    steam_config: { id: string; data: string }
  }
}
export function models(ctx: Context) {
  ctx.model.extend('steam_watch', { id: 'unsigned', platform: 'string', channel: 'string', bot: 'string', steamid: 'string', owner: 'string', nickname: 'string' }, { autoInc: true, unique: [['platform', 'channel', 'steamid']] })
  ctx.model.extend('steam_group', {
    id: 'string', platform: 'string', channel: 'string', bot: 'string',
    enabled: { type: 'boolean', initial: true },
    achievements: { type: 'boolean', initial: true },
    owned: { type: 'boolean', initial: true },
    rank: 'boolean',
    lastRank: 'string',
    maxSize: 'unsigned',
    quietStart: 'integer',
    quietEnd: 'integer',
    notifyPresence: 'boolean',
    image: 'boolean',
  })
  ctx.model.extend('steam_state', {
    steamid: 'string', name: 'string', game: 'string', gameName: 'string', state: 'integer', started: 'double', pending: 'double', next: 'double', seen: 'double',
    owned: 'list', ownedReady: 'boolean', ownedAt: 'double', achievements: 'list', achievementGame: 'string', achievementAt: 'double',
  }, { primary: 'steamid' })
  ctx.model.extend('steam_record', { id: 'unsigned', steamid: 'string', game: 'string', name: 'string', start: 'double', end: 'double', channels: 'list' }, { autoInc: true })
  ctx.model.extend('steam_block', { id: 'string', kind: 'string', value: 'string' })
  ctx.model.extend('steam_owned_grace', { id: 'string', steamid: 'string', game: 'string', removed: 'double' })
  ctx.model.extend('steam_budget', { id: 'string', day: 'double', calls: 'unsigned' })
  ctx.model.extend('steam_notification', { id: 'unsigned', channel: 'string', message: 'text', due: 'double', attempts: 'unsigned' }, { autoInc: true })
  ctx.model.extend('steam_final_achievement', { id: 'string', steamid: 'string', game: 'string', name: 'string', player: 'string', baseline: 'list', due: 'double' })
  ctx.model.extend('steam_config', { id: 'string', data: 'text' })
}

export function groupId(platform: string, channel: string) { return `${platform}:${channel}` }

export function dayStart(now: number, offset: number): number {
  const shift = offset * 3600000
  return Math.floor((now + shift) / 86400000) * 86400000 - shift
}

// 排行榜按本地凌晨 4 点结算，跨午夜的游戏计入上一「游戏日」
export function rankDayStart(now: number, offset: number): number {
  const shift = (offset - 4) * 3600000
  return Math.floor((now + shift) / 86400000) * 86400000 - shift
}
