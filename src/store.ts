import { h, type Context, type Session } from 'koishi'
import { items, number, object, text } from './api'
import type { Config } from './config'
import { renderPriceCard, type GamePriceDetail, type PriceRegionItem } from './render'

function normalize(value: string) {
  return value.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
}

function decodeHtml(value: string) {
  return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
}

function bigrams(value: string) {
  const chars = [...value]
  const set = new Set<string>()
  for (let i = 0; i + 1 < chars.length; i++) {
    const a = chars[i]
    const b = chars[i + 1]
    if (a !== undefined && b !== undefined) set.add(a + b)
  }
  const only = chars.length === 1 ? chars[0] : undefined
  if (only !== undefined) set.add(only)
  return set
}

// Score how closely a game title matches the query; exact/substring hits outrank fuzzy character overlap.
function relevance(query: string, name: string) {
  const q = normalize(query)
  const n = normalize(name)
  if (!q) return 0
  if (n === q) return 1000
  if (n.includes(q)) return 700 + q.length * 3
  if (q.includes(n)) return 600 + n.length * 2
  const queryChars = new Set([...q])
  const nameChars = new Set([...n])
  let hit = 0
  for (const ch of queryChars) if (nameChars.has(ch)) hit++
  const overlap = queryChars.size ? hit / queryChars.size : 0
  const a = bigrams(q)
  const b = bigrams(n)
  let inter = 0
  for (const gram of a) if (b.has(gram)) inter++
  const dice = a.size && b.size ? (2 * inter) / (a.size + b.size) : 0
  return Math.round(400 * overlap + 200 * dice)
}

export function storeCommands(ctx: Context, config: Config) {
  const pending = new Map<string, { expires: number; games: { id: string; name: string }[] }>()
  async function card(appid: string) {
    if (!/^\d+$/.test(appid)) return '请输入有效的 Steam AppID'
    const regions: PriceRegionItem[] = []
    let title = ''
    let description = ''
    let headerImage = ''
    let isFree = false
    let developers = ''
    let publishers = ''
    let releaseDate = ''
    let tags: string[] = []
    let mainPrice: GamePriceDetail['mainPrice'] = undefined

    const regionNames: Record<string, string> = {
      cn: '国区',
      hk: '港区',
      tw: '台区',
      jp: '日区',
      us: '美区'
    }

    for (const country of ['cn', 'hk', 'tw', 'jp', 'us']) {
      try {
        const data = object(await ctx.http.get<unknown>('https://store.steampowered.com/api/appdetails', { params: { appids: appid, cc: country, l: 'schinese' }, timeout: 10000 }))
        const entry = object(data[appid])
        if (!entry.success) {
          regions.push({ country, label: regionNames[country] || country.toUpperCase(), price: '不可用' })
          continue
        }
        const game = object(entry.data)
        title ||= text(game.name)
        description ||= text(game.short_description).replace(/<[^>]*>/g, '')
        headerImage ||= text(game.header_image)
        if (game.is_free) isFree = true
        developers ||= items(game.developers).map(d => text(d)).join('、')
        publishers ||= items(game.publishers).map(p => text(p)).join('、')
        if (game.release_date) releaseDate ||= text(object(game.release_date).date)
        if (!tags.length && (game.genres || game.categories)) {
          const gList = items(game.genres).map(g => text(object(g).description))
          const cList = items(game.categories).map(c => text(object(c).description))
          tags = Array.from(new Set([...gList, ...cList])).slice(0, 6)
        }

        if (game.is_free) {
          regions.push({ country, label: regionNames[country] || country.toUpperCase(), price: '免费' })
        } else if (game.price_overview) {
          const price = object(game.price_overview)
          const cut = number(price.discount_percent)
          const cur = text(price.final_formatted)
          const reg = cut > 0 ? text(price.initial_formatted) : undefined
          regions.push({ country, label: regionNames[country] || country.toUpperCase(), price: cur, cut: cut > 0 ? cut : undefined, regular: reg })
          if (!mainPrice && (country === 'cn' || cur)) {
            mainPrice = { current: cur, regular: reg, discountPercent: cut > 0 ? cut : undefined }
          }
        } else {
          regions.push({ country, label: regionNames[country] || country.toUpperCase(), price: '暂无价格' })
        }
      } catch {
        regions.push({ country, label: regionNames[country] || country.toUpperCase(), price: '查询超时' })
      }
    }
    if (!title) return '未找到游戏，或商店暂不可用'

    let itadLow: GamePriceDetail['itadLow'] = undefined
    let itadError: string | undefined = undefined
    if (config.itadKey) {
      try {
        const lookup = object(await ctx.http.get<unknown>('https://api.isthereanydeal.com/games/lookup/v1', { params: { key: config.itadKey, appid }, timeout: 10000 }))
        if (lookup.found) {
          const id = text(object(lookup.game).id)
          const lows = items(await ctx.http.post<unknown>('https://api.isthereanydeal.com/games/historylow/v1', [id], { params: { key: config.itadKey, country: 'US' }, timeout: 10000 }))
          const low = lows[0] ? object(lows[0]) : undefined
          if (low?.low) {
            const price = object(object(low.low).price)
            itadLow = { amount: number(price.amount), currency: text(price.currency) }
          }
        }
      } catch { itadError = 'ITAD 暂不可用，未取得历史价格' }
    }

    const detail: GamePriceDetail = {
      appid,
      title,
      headerImage: headerImage || undefined,
      description: description || undefined,
      developers: developers || undefined,
      publishers: publishers || undefined,
      releaseDate: releaseDate || undefined,
      tags: tags.length ? tags : undefined,
      isFree,
      mainPrice,
      regions,
      itadLow,
      itadError
    }

    return renderPriceCard(ctx, detail, config.image)
  }
  async function collect(term: string) {
    const seen = new Map<string, string>()
    const add = (id: string, name: string) => {
      if (/^\d+$/.test(id) && name && !seen.has(id)) seen.set(id, name)
    }
    try {
      const data = object(await ctx.http.get<unknown>('https://store.steampowered.com/api/storesearch/', { params: { term, l: 'schinese', cc: 'cn' }, timeout: 10000 }))
      for (const entry of items(data.items)) {
        const item = object(entry)
        add(String(number(item.id)), text(item.name))
      }
    } catch {}
    if (seen.size < 3) {
      try {
        const url = 'https://store.steampowered.com/search/?term=' + encodeURIComponent(term) + '&l=schinese&cc=cn'
        const html = String(await ctx.http.get(url, { responseType: 'text' as const, timeout: 10000 }))
        const re = /data-ds-appid="(\d+)"[\s\S]*?<span class="title">([^<]+)<\/span>/g
        let match: RegExpExecArray | null
        while ((match = re.exec(html)) && seen.size < 15) {
          const id = match[1]
          const name = match[2]
          if (id && name) add(id, decodeHtml(name))
        }
      } catch {}
    }
    return [...seen].map(([id, name]) => ({ id, name }))
  }
  async function search(session: Session, query: string, first: boolean) {
    const key = `${session.sid}:${session.channelId}:${session.userId}`
    const candidate = pending.get(key)
    if (/^\d{1,2}$/.test(query) && candidate) {
      if (candidate.expires < Date.now()) { pending.delete(key); return '候选已过期，请重新查询' }
      const game = candidate.games[Number(query) - 1]
      if (!game) return '候选序号无效'
      pending.delete(key)
      return card(game.id)
    }
    const term = Object.entries(config.gameAliases).find(([alias]) => normalize(alias) === normalize(query))?.[1] ?? query.trim()
    const appid = /^\d+$/.test(term) ? term : /^https?:\/\/store\.steampowered\.com\/app\/(\d+)/.exec(term)?.[1]
    if (appid) return card(appid)
    const games = (await collect(term))
      .map(game => ({ ...game, score: relevance(term, game.name) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(({ id, name }) => ({ id, name }))
    const game = games[0]
    if (!game) return '没有找到匹配的游戏'
    if (first || games.length === 1) return card(game.id)
    pending.set(key, { expires: Date.now() + 180000, games })
    return h.text(`请回复序号（3 分钟内有效）：\n${games.map((item, index) => `${index + 1}. ${item.name}`).join('\n')}`)
  }
  ctx.command('steam.price <query:text>', '查询游戏名 / 简称 / AppID / 链接；-p/--px 首项，-g/--game 详情')
    .option('first', '-p, --px 直接选择首项')
    .option('detail', '-g, --game 查询游戏详情和多地区价格')
    .action(async ({ session, options }, query) => {
    if (!session || !query) return '用法：steam price [-p/--px | -g/--game] 游戏名 / 简称 / AppID / 商店链接'
    if (options?.first && options.detail) return '-p/--px 与 -g/--game 不能同时使用'
    try { return await search(session, query, !!options?.first) } catch { return '价格查询失败，请稍后重试' }
  })
  ctx.middleware(async (session, next) => {
    const key = `${session.sid}:${session.channelId}:${session.userId}`
    if (!pending.has(key) || !/^\d{1,2}$/.test(session.content ?? '')) return next()
    try { return await search(session, session.content ?? '', false) } catch { return '价格查询失败' }
  })
  ctx.setInterval(() => { for (const [key, value] of pending) if (value.expires < Date.now()) pending.delete(key) }, 60000)
}
