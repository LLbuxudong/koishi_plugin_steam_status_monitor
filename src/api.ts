import type { Context } from 'koishi'

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Steam 返回了无效数据')
  return value as Record<string, unknown>
}

export function items(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Steam 返回了无效列表')
  return value
}

export function text(value: unknown): string { return typeof value === 'string' ? value : '' }
export function number(value: unknown): number { return typeof value === 'number' && Number.isFinite(value) ? value : 0 }

export interface Player {
  steamid: string
  name: string
  state: number
  game: string
  gameName: string
  avatar: string
  lastOnline: number
}

export interface Game { appid: string; name: string; minutes: number }
export interface Achievement { id: string; name: string; unlocked: boolean; time: number }

export function friendCode(steamid: string): string {
  try {
    const val = BigInt(steamid) - 76561197960265728n
    return val > 0n ? val.toString() : steamid
  } catch {
    return steamid
  }
}

export class Steam {
  constructor(private readonly ctx: Context, private readonly key: string) {}

  async request(path: string, params: Record<string, string> = {}): Promise<Record<string, unknown>> {
    if (!this.key) throw new Error('请在插件配置中填写 Steam API Key')
    try {
      return object(await this.ctx.http.get<unknown>(`https://api.steampowered.com/${path}`, {
        params: { ...params, key: this.key }, timeout: 15000,
      }))
    } catch {
      // HTTP errors may contain a URL with the API key; never forward those errors.
      throw new Error('Steam API 请求失败，请检查密钥、网络和资料隐私设置')
    }
  }

  async resolve(input: string): Promise<string> {
    const raw = input.trim()
    if (/^7656119\d{10}$/.test(raw)) return raw
    if (/^\d{1,10}$/.test(raw)) return (BigInt(raw) + 76561197960265728n).toString()
    const profile = /^https?:\/\/steamcommunity\.com\/profiles\/(\d{17})\/?(?:[?#].*)?$/.exec(raw)
    if (profile?.[1]) return profile[1]
    const vanity = /^https?:\/\/steamcommunity\.com\/id\/([^/?#]+)\/?(?:[?#].*)?$/.exec(raw)?.[1]
    if (!vanity && !/^[\w-]{2,64}$/.test(raw)) throw new Error('Steam 好友码或账号格式错误，请输入纯数字好友码（如 123456789）、SteamID64 或资料链接')
    const response = object((await this.request('ISteamUser/ResolveVanityURL/v1/', { vanityurl: vanity ?? raw })).response)
    const id = text(response.steamid)
    if (!/^\d{17}$/.test(id)) throw new Error('未找到该 Steam 用户，请确认好友码或账号是否正确')
    return id
  }

  async players(ids: string[]): Promise<Player[]> {
    const result: Player[] = []
    const unique = [...new Set(ids)]
    for (let index = 0; index < unique.length; index += 100) {
      const response = object((await this.request('ISteamUser/GetPlayerSummaries/v2/', { steamids: unique.slice(index, index + 100).join(',') })).response)
      for (const entry of items(response.players)) {
        const player = object(entry)
        const steamid = text(player.steamid)
        if (!/^\d{17}$/.test(steamid)) throw new Error('Steam 返回了无效 SteamID')
        result.push({ steamid, name: text(player.personaname), state: number(player.personastate), game: text(player.gameid), gameName: text(player.gameextrainfo), avatar: text(player.avatarfull), lastOnline: number(player.lastlogoff) * 1000 })
      }
    }
    return result
  }

  async owned(id: string): Promise<Game[]> {
    const response = object((await this.request('IPlayerService/GetOwnedGames/v1/', { steamid: id, include_appinfo: '1', include_played_free_games: '1' })).response)
    if (response.game_count === 0) return []
    if (!Array.isArray(response.games)) throw new Error('游戏库不可见，请公开游戏详情')
    return response.games.map(entry => {
      const game = object(entry)
      return { appid: String(number(game.appid)), name: text(game.name), minutes: number(game.playtime_forever) }
    })
  }

  async achievements(id: string, appid: string): Promise<Achievement[]> {
    const stats = object((await this.request('ISteamUserStats/GetPlayerAchievements/v1/', { steamid: id, appid, l: 'schinese' })).playerstats)
    if (stats.success !== true) throw new Error('成就不可见或该游戏无成就')
    return items(stats.achievements ?? []).map(entry => {
      const item = object(entry)
      return { id: text(item.apiname), name: text(item.name) || text(item.apiname), unlocked: item.achieved === 1, time: number(item.unlocktime) }
    })
  }
}
