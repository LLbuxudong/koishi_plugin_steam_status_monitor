import { h, type Context } from 'koishi'
import type {} from 'koishi-plugin-puppeteer'
import { friendCode, type Achievement } from './api'
import { fetchImage } from './cache'

export interface ListPlayerItem {
  steamid: string
  name: string
  state: number
  game: string
  gameName: string
  avatar: string
  nickname?: string | undefined
  started?: number | undefined
}

export interface PriceRegionItem {
  country: string
  label: string
  price: string
  cut?: number | undefined
  regular?: string | undefined
}

export interface GamePriceDetail {
  appid: string
  title: string
  headerImage?: string | undefined
  description?: string | undefined
  developers?: string | undefined
  publishers?: string | undefined
  releaseDate?: string | undefined
  tags?: string[] | undefined
  isFree?: boolean | undefined
  mainPrice?: {
    current: string
    regular?: string | undefined
    discountPercent?: number | undefined
  } | undefined
  regions: PriceRegionItem[]
  itadLow?: {
    amount: number
    currency: string
  } | undefined
  itadError?: string | undefined
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function formatPlaytime(ms: number): string {
  const totalMin = Math.round(ms / 60000)
  if (totalMin < 60) return `${totalMin} 分钟`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return m ? `${h} 小时 ${m} 分钟` : `${h} 小时`
}

export function formatPriceText(detail: GamePriceDetail): string {
  const parts: string[] = [detail.title]
  if (detail.description) parts.push(detail.description)
  for (const reg of detail.regions) {
    if (reg.cut && reg.cut > 0) {
      parts.push(`${reg.country.toUpperCase()}: ${reg.price} (-${reg.cut}%)`)
    } else {
      parts.push(`${reg.country.toUpperCase()}: ${reg.price}`)
    }
  }
  if (detail.itadLow) {
    parts.push(`ITAD 历史低价（美国区）：${detail.itadLow.amount} ${detail.itadLow.currency}`)
  } else if (detail.itadError) {
    parts.push(detail.itadError)
  }
  parts.push(`https://store.steampowered.com/app/${detail.appid}/`)
  return parts.join('\n')
}

export async function renderPriceCard(ctx: Context, detail: GamePriceDetail, image: boolean): Promise<string> {
  const textFallback = formatPriceText(detail)
  if (!image || !ctx.puppeteer) return h.text(textFallback).toString()

  const title = escapeHtml(detail.title || 'Steam 游戏')
  const description = escapeHtml(detail.description || '暂无游戏简介')
  const appid = escapeHtml(detail.appid)
  const headerUrl = detail.headerImage || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`
  const headerImg = escapeHtml(await fetchImage(ctx, headerUrl))
  const tagsHtml = (detail.tags || []).slice(0, 6).map(t => `<span class="tag">${escapeHtml(t)}</span>`).join('')

  let mainPriceHtml = ''
  if (detail.isFree) {
    mainPriceHtml = `<div class="main-price free"><span class="price-val">免费开玩</span></div>`
  } else if (detail.mainPrice) {
    const cut = detail.mainPrice.discountPercent || 0
    const regular = detail.mainPrice.regular ? `<span class="regular-price">${escapeHtml(detail.mainPrice.regular)}</span>` : ''
    const discount = cut > 0 ? `<span class="discount-badge">-${cut}%</span>` : ''
    mainPriceHtml = `<div class="main-price">
      ${discount}
      <div class="price-block">
        ${regular}
        <span class="price-val">${escapeHtml(detail.mainPrice.current)}</span>
      </div>
    </div>`
  } else {
    mainPriceHtml = `<div class="main-price"><span class="price-val">暂无价格</span></div>`
  }

  const itadHtml = detail.itadLow ? `
    <div class="itad-pill">
      <span class="itad-tag">ITAD 史低</span>
      <span class="itad-val">${detail.itadLow.amount} ${escapeHtml(detail.itadLow.currency)} (美区)</span>
    </div>
  ` : ''

  const regionsHtml = detail.regions.map(r => {
    const cutBadge = r.cut && r.cut > 0 ? `<span class="mini-cut">-${r.cut}%</span>` : ''
    return `<div class="region-row">
      <span class="region-flag">${escapeHtml(r.label || r.country.toUpperCase())}</span>
      <div class="region-price-wrap">
        ${cutBadge}
        <span class="region-price">${escapeHtml(r.price)}</span>
      </div>
    </div>`
  }).join('')

  const devInfo = [
    detail.developers ? `开发: ${escapeHtml(detail.developers)}` : '',
    detail.publishers ? `发行: ${escapeHtml(detail.publishers)}` : '',
    detail.releaseDate ? `发售: ${escapeHtml(detail.releaseDate)}` : '',
  ].filter(Boolean).join(' · ')

  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<style>
:root {
  --bg: #0c1421;
  --card-bg: #141f30;
  --card-inner: #19273c;
  --border: #24354c;
  --border-light: #324765;
  --text: #e7edf4;
  --muted: #8ea2be;
  --faint: #596e89;
  --accent: #66c0f4;
  --green: #a4d007;
  --green-bg: #4c6b22;
  --green-text: #d2f34c;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 640px;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Microsoft YaHei", sans-serif;
  padding: 24px;
}
.game-card {
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.4);
}
.banner-wrap {
  position: relative;
  width: 100%;
  height: 240px;
  background: #090e17;
  overflow: hidden;
}
.header-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.banner-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(12,20,33,0.1) 0%, rgba(12,20,33,0.3) 60%, rgba(20,31,48,1) 100%);
}
.appid-pill {
  position: absolute;
  top: 14px;
  right: 14px;
  background: rgba(12, 20, 33, 0.85);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 20px;
  padding: 4px 12px;
  font-size: 12px;
  color: var(--muted);
  font-family: ui-monospace, monospace;
}
.appid-pill b {
  color: #fff;
}
.card-content {
  padding: 20px 24px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.header-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}
.game-title {
  font-size: 24px;
  font-weight: 700;
  color: #ffffff;
  line-height: 1.25;
  letter-spacing: 0.3px;
}
.tags-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.tag {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(102, 192, 244, 0.12);
  color: var(--accent);
  border: 1px solid rgba(102, 192, 244, 0.25);
  white-space: nowrap;
}
.description {
  font-size: 13px;
  color: var(--muted);
  line-height: 1.5;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.price-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--card-inner);
  border: 1px solid var(--border-light);
  border-radius: 12px;
  padding: 14px 18px;
}
.main-price {
  display: flex;
  align-items: center;
  gap: 12px;
}
.discount-badge {
  background: var(--green-bg);
  color: var(--green-text);
  font-size: 18px;
  font-weight: 700;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px solid #5c7e10;
  letter-spacing: 0.5px;
}
.price-block {
  display: flex;
  flex-direction: column;
}
.regular-price {
  font-size: 13px;
  color: var(--faint);
  text-decoration: line-through;
}
.price-val {
  font-size: 24px;
  font-weight: 700;
  color: #ffffff;
}
.main-price.free .price-val {
  color: var(--green);
}
.itad-pill {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}
.itad-tag {
  font-size: 11px;
  color: #f3c84c;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.itad-val {
  font-size: 13px;
  color: var(--text);
  font-weight: 500;
  font-family: ui-monospace, monospace;
}
.regions-card {
  background: var(--card-inner);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 12px 16px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
  gap: 12px;
}
.region-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.region-flag {
  font-size: 12px;
  color: var(--muted);
  font-weight: 500;
}
.region-price-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
}
.region-price {
  font-size: 13px;
  color: #ffffff;
  font-weight: 600;
}
.mini-cut {
  background: var(--green-bg);
  color: var(--green-text);
  font-size: 10px;
  font-weight: 700;
  padding: 1px 4px;
  border-radius: 3px;
}
.footer-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12px;
  color: var(--faint);
}
.store-link {
  color: var(--accent);
  text-decoration: none;
  font-size: 12px;
}
</style>
<body>
  <div class="game-card">
    <div class="banner-wrap">
      <img class="header-img" src="${headerImg}" alt="${title}" onerror="this.style.display='none'">
      <div class="banner-overlay"></div>
      <div class="appid-pill">AppID: <b>${appid}</b></div>
    </div>
    <div class="card-content">
      <div class="header-block">
        <div class="title-row">
          <h1 class="game-title">${title}</h1>
        </div>
        ${tagsHtml ? `<div class="tags-row">${tagsHtml}</div>` : ''}
        <p class="description">${description}</p>
      </div>
      <div class="price-section">
        ${mainPriceHtml}
        ${itadHtml}
      </div>
      <div class="regions-card">
        ${regionsHtml}
      </div>
      <div class="footer-meta">
        <span>${escapeHtml(devInfo)}</span>
        <span class="store-link">store.steampowered.com/app/${appid}/</span>
      </div>
    </div>
  </div>
</body>
</html>`

  const page = await ctx.puppeteer.page()
  try {
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    const body = await page.$('body')
    if (!body) throw new Error('Steam 价格卡片生成失败')
    return h.image(await body.screenshot({ type: 'png' }), 'image/png').toString()
  } finally {
    await page.close()
  }
}

export interface RankItem {
  id?: string
  steamid?: string
  name: string
  minutes: number
}

export interface MyGameItem {
  appid: string
  name: string
  minutes: number
}

export interface MyGamesPlayerInfo {
  name: string
  avatar?: string
  steamid: string
}

export interface ProfileCardData {
  steamid: string
  name: string
  avatar?: string
  state: number
  gameName?: string
}

export async function renderAchievements(ctx: Context, player: string, game: string, achievements: Achievement[], image: boolean): Promise<string> {
  const unlocked = achievements.filter(a => a.unlocked)
  const lockedCount = achievements.length - unlocked.length
  if (!image || !ctx.puppeteer) {
    const head = `【成就】${player} · ${game}\n已解锁 ${unlocked.length} / ${achievements.length}`
    const list = unlocked.slice().sort((a, b) => b.time - a.time)
      .map(a => `🟢 ${a.name}${a.time ? ' · ' + new Date(a.time * 1000).toLocaleDateString('zh-CN') : ''}`)
      .join('\n')
    const tail = lockedCount ? `\n未解锁 ${lockedCount} 个` : ''
    return h.text(`${head}\n${list}${tail}`).toString()
  }

  const unlockedSorted = unlocked.slice().sort((a, b) => b.time - a.time)
  const rows = unlockedSorted.map(a => {
    const when = a.time ? `<span class="ach-time">${new Date(a.time * 1000).toLocaleDateString('zh-CN')}</span>` : ''
    return `<div class="ach-row"><span class="ach-check">✓</span><div class="ach-info"><span class="ach-name">${escapeHtml(a.name)}</span>${when}</div></div>`
  }).join('')
  const pct = achievements.length ? Math.round((unlocked.length / achievements.length) * 100) : 0

  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<style>
:root{--bg:#101826;--card:#162132;--inner:#1c2a3d;--border:#2a3a52;--text:#e7edf4;--muted:#aab8c8;--faint:#7d93ac;--accent:#66c0f4;--green:#a4d007;--gold:#ffd700}
*{box-sizing:border-box;margin:0;padding:0}
body{width:580px;background:radial-gradient(circle at top right,#1b2838 0%,#101826 100%);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Microsoft YaHei",sans-serif;padding:24px}
.card{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:22px 24px;box-shadow:0 16px 36px rgba(0,0,0,.4)}
.header{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding-bottom:14px;border-bottom:1px solid var(--border);margin-bottom:14px}
.player{font-size:19px;font-weight:700;color:#fff}
.game{font-size:13px;color:var(--muted)}
.progress-block{margin-bottom:14px}
.progress-top{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px}
.progress-label{font-size:12px;color:var(--muted)}
.progress-val{font-size:16px;font-weight:700;color:var(--accent)}
.bar-bg{height:8px;border-radius:99px;background:var(--inner);overflow:hidden}
.bar-fill{height:100%;border-radius:99px;background:linear-gradient(90deg,var(--accent),#2b6cff)}
.ach-list{display:flex;flex-direction:column;gap:8px;max-height:520px;overflow:hidden}
.ach-row{display:flex;align-items:center;gap:10px;background:var(--inner);border:1px solid var(--border);border-radius:10px;padding:10px 12px}
.ach-check{width:20px;height:20px;border-radius:50%;background:var(--green);color:#0c1421;font-size:13px;font-weight:700;display:grid;place-items:center;flex:none}
.ach-info{display:flex;flex-direction:column;gap:2px;min-width:0}
.ach-name{font-size:13.5px;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ach-time{font-size:11.5px;color:var(--faint)}
.footer{margin-top:12px;font-size:12px;color:var(--faint);text-align:center}
</style>
<body>
<div class="card">
  <div class="header"><span class="player">${escapeHtml(player)}</span><span class="game">${escapeHtml(game)}</span></div>
  <div class="progress-block">
    <div class="progress-top"><span class="progress-label">成就进度</span><span class="progress-val">${unlocked.length} / ${achievements.length}（${pct}%）</span></div>
    <div class="bar-bg"><div class="bar-fill" style="width:${pct}%"></div></div>
  </div>
  <div class="ach-list">${rows || '<div class="footer">暂无已解锁成就</div>'}</div>
  ${lockedCount ? `<div class="footer">未解锁 ${lockedCount} 个</div>` : ''}
</div>
</body></html>`

  const page = await ctx.puppeteer.page()
  try {
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    const body = await page.$('body')
    if (!body) throw new Error('Steam 成就卡片生成失败')
    return h.image(await body.screenshot({ type: 'png' }), 'image/png').toString()
  } finally {
    await page.close()
  }
}

export async function renderRankCard(ctx: Context, title: string, items: RankItem[], image: boolean) {
  if (!image || !ctx.puppeteer) {
    if (!items.length) return h.text(`${title}\n暂无已结算游玩记录`).toString()
    return h.text(`${title}\n${items.map((item, idx) => `${idx + 1}. ${item.name}: ${Math.round(item.minutes)} 分钟`).join('\n')}`).toString()
  }

  const maxMinutes = Math.max(...items.map(i => i.minutes), 1)
  const medals = ['🥇', '🥈', '🥉']

  const listHtml = items.length ? items.map((item, index) => {
    const medal = medals[index] || `<span class="rank-num">${index + 1}</span>`
    const hours = (item.minutes / 60).toFixed(1)
    const pct = Math.min(100, Math.max(8, Math.round((item.minutes / maxMinutes) * 100)))
    const isTop3 = index < 3
    return `
    <div class="rank-row ${isTop3 ? 'top3' : ''}">
      <div class="rank-badge">${medal}</div>
      <div class="rank-info">
        <div class="rank-top">
          <span class="rank-name">${item.name.replace(/</g, '&lt;')}</span>
          <span class="rank-time"><b>${Math.round(item.minutes)}</b> 分钟 <span class="rank-hours">(${hours}h)</span></span>
        </div>
        <div class="rank-bar-bg">
          <div class="rank-bar-fill rank-bar-${Math.min(index + 1, 4)}" style="width: ${pct}%"></div>
        </div>
      </div>
    </div>`
  }).join('') : '<div class="empty-hint">暂无已结算游玩记录</div>'

  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<style>
:root {
  --bg: #101826;
  --card-bg: rgba(22, 33, 50, 0.85);
  --border: rgba(66, 81, 104, 0.45);
  --text: #e7edf4;
  --muted: #aab8c8;
  --accent: #66c0f4;
  --gold: #ffd700;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 580px;
  background: radial-gradient(circle at top right, #1b2838 0%, #101826 100%);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  padding: 24px;
}
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
}
.title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}
.logo-icon {
  width: 26px;
  height: 26px;
  fill: var(--accent);
}
.title {
  font-size: 20px;
  font-weight: 700;
  color: #fff;
  letter-spacing: 0.5px;
}
.stat-pill {
  font-size: 12px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
  padding: 4px 10px;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.rank-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.rank-row {
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 14px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.2);
}
.rank-row.top3 {
  border-color: rgba(102, 192, 244, 0.4);
  background: linear-gradient(90deg, rgba(26, 42, 66, 0.95) 0%, rgba(22, 33, 50, 0.85) 100%);
}
.rank-badge {
  font-size: 22px;
  min-width: 32px;
  text-align: center;
}
.rank-num {
  font-size: 14px;
  font-weight: 700;
  color: #7d93ac;
  font-family: ui-monospace, monospace;
}
.rank-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.rank-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
.rank-name {
  font-size: 15px;
  font-weight: 600;
  color: #ffffff;
}
.rank-time {
  font-size: 13px;
  color: var(--muted);
}
.rank-time b {
  color: #66c0f4;
  font-size: 15px;
}
.rank-hours {
  font-size: 11px;
  color: #7d93ac;
}
.rank-bar-bg {
  height: 6px;
  background: rgba(0, 0, 0, 0.35);
  border-radius: 3px;
  overflow: hidden;
}
.rank-bar-fill {
  height: 100%;
  border-radius: 3px;
}
.rank-bar-1 { background: linear-gradient(90deg, #ffd700, #ffae00); }
.rank-bar-2 { background: linear-gradient(90deg, #e0e0e0, #b0bec5); }
.rank-bar-3 { background: linear-gradient(90deg, #cd7f32, #b87333); }
.rank-bar-4 { background: linear-gradient(90deg, #46c2ff, #2979ff); }
.empty-hint {
  text-align: center;
  padding: 30px;
  color: var(--muted);
  background: var(--card-bg);
  border-radius: 12px;
  border: 1px dashed var(--border);
}
</style>
<body>
  <div class="header">
    <div class="title-wrap">
      <svg class="logo-icon" viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-10 10c0 4.7 3.2 8.6 7.6 9.7l2.8-4.1a3 3 0 0 1-.4-.6l-4.1 1.7a8.5 8.5 0 0 1-1.3-4.2c0-1.8.6-3.5 1.6-4.9l5 2.1a3.5 3.5 0 1 1 5.3 4.2l3.7 2.5A10 10 0 0 0 12 2zm3.5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>
      <span class="title">${title}</span>
    </div>
    <div class="stat-pill">共 ${items.length} 位上榜玩家</div>
  </div>
  <div class="rank-list">
    ${listHtml}
  </div>
</body>
</html>`

  const page = await ctx.puppeteer.page()
  try {
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    const body = await page.$('body')
    if (!body) throw new Error('Steam 排行榜图片生成失败')
    return h.image(await body.screenshot({ type: 'png' }), 'image/png').toString()
  } finally {
    await page.close()
  }
}

export async function renderMyGamesCard(ctx: Context, games: MyGameItem[], image: boolean, player?: MyGamesPlayerInfo) {
  const sorted = [...games].sort((a, b) => b.minutes - a.minutes)
  if (!image || !ctx.puppeteer) {
    const head = player ? `【${player.name}】(${player.steamid})\n` : ''
    return h.text(`${head}共 ${sorted.length} 款游戏\n${sorted.slice(0, 50).map(g => `${g.name}: ${Math.round(g.minutes / 60)} 小时`).join('\n')}`).toString()
  }

  const topGames = sorted.slice(0, 30)
  const totalHours = Math.round(sorted.reduce((acc, g) => acc + g.minutes, 0) / 60)

  const [thumbUrls, avatarSrc] = await Promise.all([
    Promise.all(topGames.map(game => fetchImage(ctx, `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.appid}/header.jpg`))),
    player?.avatar ? fetchImage(ctx, player.avatar) : Promise.resolve('')
  ])

  const userHeaderHtml = player ? `
    <div class="user-header">
      <div class="user-avatar-wrap">
        <img class="user-avatar" src="${escapeHtml(avatarSrc)}" alt="Avatar" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2248%22 height=%2248%22><rect width=%2248%22 height=%2248%22 fill=%22%231e2837%22/></svg>'">
      </div>
      <div class="user-meta">
        <div class="user-name">${escapeHtml(player.name)}</div>
        <div class="user-ids">
          <span class="id-pill">SteamID: ${escapeHtml(player.steamid)}</span>
          <span class="id-pill">好友码: ${escapeHtml(friendCode(player.steamid))}</span>
        </div>
      </div>
    </div>
  ` : ''

  const itemsHtml = topGames.map((game, index) => {
    const hours = Math.round(game.minutes / 60)
    const timeText = hours >= 1 ? `${hours} 小时` : `${game.minutes} 分钟`
    const thumbUrl = thumbUrls[index]
    const safeName = escapeHtml(game.name)
    return `
    <div class="game-grid-card">
      <div class="thumb-wrap">
        <img class="game-thumb" src="${thumbUrl}" alt="${safeName}" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22320%22 height=%22150%22><rect width=%22320%22 height=%22150%22 fill=%22%231e2837%22/><text x=%2250%25%22 y=%2250%25%22 fill=%22%2366c0f4%22 dominant-baseline=%22middle%22 text-anchor=%22middle%22 font-size=%2214%22 font-family=%22sans-serif%22>No Image</text></svg>'">
        <span class="game-rank-badge">#${index + 1}</span>
      </div>
      <div class="game-details">
        <div class="game-name" title="${safeName}">${safeName}</div>
        <div class="game-time">⏱️ <b>${timeText}</b></div>
      </div>
    </div>`
  }).join('')

  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<style>
:root {
  --bg: #101826;
  --card-bg: rgba(22, 33, 50, 0.85);
  --border: rgba(66, 81, 104, 0.45);
  --text: #e7edf4;
  --muted: #aab8c8;
  --accent: #66c0f4;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 640px;
  background: radial-gradient(circle at top right, #1b2838 0%, #101826 100%);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  padding: 24px;
}
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
}
.title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}
.logo-icon {
  width: 26px;
  height: 26px;
  fill: var(--accent);
}
.title {
  font-size: 20px;
  font-weight: 700;
  color: #fff;
  letter-spacing: 0.5px;
}
.stat-pill {
  font-size: 12px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
  padding: 4px 10px;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.stat-pill b {
  color: var(--accent);
}
.user-header {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 8px 12px;
  margin-bottom: 16px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.2);
}
.user-avatar-wrap {
  width: 24px;
  height: 24px;
  border-radius: 4px;
  overflow: hidden;
  background: #1e2837;
  border: 1.5px solid var(--accent);
  flex-shrink: 0;
}
.user-avatar {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.user-meta {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.user-name {
  font-size: 14px;
  font-weight: 700;
  color: #fff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex-shrink: 1;
}
.user-ids {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: nowrap;
  flex-shrink: 0;
}
.id-pill {
  font-size: 11px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
  padding: 2px 8px;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-family: ui-monospace, monospace;
}
.games-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}
.game-grid-card {
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 4px 12px rgba(0,0,0,0.25);
}
.thumb-wrap {
  position: relative;
  width: 100%;
  height: 86px;
  background: #151d2a;
  overflow: hidden;
}
.game-thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.game-rank-badge {
  position: absolute;
  top: 4px;
  left: 4px;
  background: rgba(10, 16, 26, 0.85);
  color: var(--accent);
  font-size: 10px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid rgba(102, 192, 244, 0.3);
  font-family: ui-monospace, monospace;
}
.game-details {
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  justify-content: space-between;
}
.game-name {
  font-size: 13px;
  font-weight: 600;
  color: #ffffff;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  min-height: 34px;
}
.game-time {
  font-size: 11.5px;
  color: #8faec9;
}
.game-time b {
  color: #66c0f4;
  font-size: 12.5px;
}
.footer-note {
  margin-top: 18px;
  text-align: center;
  font-size: 12px;
  color: #6a7c93;
}
</style>
<body>
  <div class="header">
    <div class="title-wrap">
      <svg class="logo-icon" viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-10 10c0 4.7 3.2 8.6 7.6 9.7l2.8-4.1a3 3 0 0 1-.4-.6l-4.1 1.7a8.5 8.5 0 0 1-1.3-4.2c0-1.8.6-3.5 1.6-4.9l5 2.1a3.5 3.5 0 1 1 5.3 4.2l3.7 2.5A10 10 0 0 0 12 2zm3.5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>
      <span class="title">Steam 游戏库</span>
    </div>
    <div class="stat-pill">共 <b>${sorted.length}</b> 款游戏 · 累计 <b>${totalHours}</b> 小时</div>
  </div>
  ${userHeaderHtml}
  <div class="games-grid">
    ${itemsHtml}
  </div>
  <div class="footer-note">展示时长前 ${topGames.length} 款游戏（默认按时长降序）</div>
</body>
</html>`

  const page = await ctx.puppeteer.page()
  try {
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    const body = await page.$('body')
    if (!body) throw new Error('Steam 游戏库图片生成失败')
    return h.image(await body.screenshot({ type: 'png' }), 'image/png').toString()
  } finally {
    await page.close()
  }
}

export async function renderProfileCard(ctx: Context, data: ProfileCardData, image: boolean) {
  const isPlaying = Boolean(data.gameName)
  const isOnline = data.state > 0
  const statusClass = isPlaying ? 'playing' : (isOnline ? 'online' : 'offline')
  const statusText = isPlaying ? '正在游戏' : (isOnline ? '在线' : '离线')
  const code = (BigInt(data.steamid) - 76561197960265728n).toString()

  if (!image || !ctx.puppeteer) {
    return h.text(`${data.name}\nSteamID: ${data.steamid}\n好友码: ${code}\n${data.gameName || statusText}\nhttps://steamcommunity.com/profiles/${data.steamid}`).toString()
  }

  const avatarTag = data.avatar
    ? `<img class="profile-avatar" src="${escapeHtml(await fetchImage(ctx, data.avatar))}" alt="Avatar">`
    : `<div class="profile-avatar avatar-placeholder">${data.name.slice(0, 1).toUpperCase()}</div>`

  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<style>
:root {
  --bg: #101826;
  --card-bg: rgba(22, 33, 50, 0.9);
  --border: rgba(66, 81, 104, 0.45);
  --text: #e7edf4;
  --muted: #aab8c8;
  --accent: #66c0f4;
  --playing-color: #a4d007;
  --online-color: #6dcff6;
  --offline-color: #8b98a5;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 580px;
  background: radial-gradient(circle at top right, #1b2838 0%, #101826 100%);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  padding: 24px;
}
.profile-card {
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 24px;
  box-shadow: 0 10px 30px rgba(0,0,0,0.5);
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.profile-top {
  display: flex;
  align-items: center;
  gap: 18px;
}
.profile-avatar {
  width: 72px;
  height: 72px;
  border-radius: 12px;
  object-fit: cover;
  flex-shrink: 0;
  box-shadow: 0 4px 12px rgba(0,0,0,0.4);
}
.playing .profile-avatar { border: 3px solid var(--playing-color); }
.online .profile-avatar { border: 3px solid var(--online-color); }
.offline .profile-avatar { border: 3px solid var(--offline-color); }
.avatar-placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #253952;
  color: #fff;
  font-size: 28px;
  font-weight: 700;
}
.profile-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.profile-name-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.profile-name {
  font-size: 20px;
  font-weight: 700;
  color: #ffffff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.status-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 4px;
  flex-shrink: 0;
}
.playing .status-badge { background: rgba(164, 208, 7, 0.15); color: var(--playing-color); border: 1px solid rgba(164, 208, 7, 0.4); }
.online .status-badge { background: rgba(109, 207, 246, 0.15); color: var(--online-color); border: 1px solid rgba(109, 207, 246, 0.4); }
.offline .status-badge { background: rgba(139, 152, 165, 0.15); color: var(--offline-color); border: 1px solid rgba(139, 152, 165, 0.4); }
.profile-game {
  font-size: 14px;
  color: var(--playing-color);
  font-weight: 600;
}
.profile-status-desc {
  font-size: 13px;
  color: var(--muted);
}
.profile-meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  background: rgba(10, 16, 26, 0.5);
  padding: 14px;
  border-radius: 10px;
  border: 1px solid rgba(255,255,255,0.06);
}
.meta-box {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.meta-label {
  font-size: 11px;
  color: #6a7c93;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.meta-val {
  font-family: ui-monospace, monospace;
  font-size: 13px;
  color: #8faec9;
}
.meta-val.highlight {
  color: #ffffff;
  font-weight: 600;
}
.profile-url {
  font-size: 12px;
  color: #66c0f4;
  text-decoration: none;
  word-break: break-all;
  display: block;
}
</style>
<body>
  <div class="profile-card ${statusClass}">
    <div class="profile-top">
      ${avatarTag}
      <div class="profile-info">
        <div class="profile-name-row">
          <span class="profile-name">${data.name.replace(/</g, '&lt;')}</span>
          <span class="status-badge">${statusText}</span>
        </div>
        ${isPlaying ? `<div class="profile-game">正在玩 ${data.gameName?.replace(/</g, '&lt;')}</div>` : `<div class="profile-status-desc">${statusText}</div>`}
      </div>
    </div>
    <div class="profile-meta-grid">
      <div class="meta-box">
        <span class="meta-label">Steam 好友码</span>
        <span class="meta-val highlight">${code}</span>
      </div>
      <div class="meta-box">
        <span class="meta-label">SteamID64</span>
        <span class="meta-val">${data.steamid}</span>
      </div>
    </div>
    <a class="profile-url" href="https://steamcommunity.com/profiles/${data.steamid}">https://steamcommunity.com/profiles/${data.steamid}</a>
  </div>
</body>
</html>`

  const page = await ctx.puppeteer.page()
  try {
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    const body = await page.$('body')
    if (!body) throw new Error('Steam 个人资料图片生成失败')
    return h.image(await body.screenshot({ type: 'png' }), 'image/png').toString()
  } finally {
    await page.close()
  }
}

export function formatListText(players: ListPlayerItem[]): string {
  if (!players.length) return '暂无监控用户'
  const statusWeight = (p: ListPlayerItem) => {
    if (p.game) return 0
    if (p.state > 0) return 1
    return 2
  }
  const sorted = [...players].sort((a, b) => {
    const wa = statusWeight(a)
    const wb = statusWeight(b)
    if (wa !== wb) return wa - wb
    return a.name.localeCompare(b.name, 'zh-CN')
  })
  return sorted.map(p => {
    const code = friendCode(p.steamid)
    const displayName = p.nickname ? `${p.nickname} (${p.name})` : p.name
    const stateStr = p.game ? `🎮 正在玩 ${p.gameName}` : (p.state > 0 ? '🟢 在线' : '⚪ 离线')
    const elapsed = p.game && p.started ? `\n已玩 ${formatPlaytime(Date.now() - p.started)}` : ''
    return `${displayName}\n${stateStr}${elapsed}\n好友码: ${code}`
  }).join('\n\n')
}

export async function renderList(ctx: Context, players: ListPlayerItem[], image: boolean): Promise<string> {
  const statusWeight = (p: ListPlayerItem) => {
    if (p.game) return 0
    if (p.state > 0) return 1
    return 2
  }
  const sortedPlayers = [...players].sort((a, b) => {
    const wa = statusWeight(a)
    const wb = statusWeight(b)
    if (wa !== wb) return wa - wb
    if (wa === 0 && a.started && b.started) return b.started - a.started
    return a.name.localeCompare(b.name, 'zh-CN')
  })

  const textFallback = formatListText(sortedPlayers)
  if (!image || !ctx.puppeteer) return h.text(textFallback).toString()
  if (!sortedPlayers.length) return render(ctx, '暂无监控用户', true)

  const avatarUrls = await Promise.all(sortedPlayers.map(p => (p.avatar ? fetchImage(ctx, p.avatar) : Promise.resolve(''))))

  const itemsHtml = sortedPlayers.map((p, index) => {
    const code = escapeHtml(friendCode(p.steamid))
    const name = escapeHtml(p.nickname ? `${p.nickname} (${p.name})` : p.name)
    const isPlaying = Boolean(p.game)
    const isOnline = p.state > 0
    const statusClass = isPlaying ? 'playing' : (isOnline ? 'online' : 'offline')
    const statusText = isPlaying ? '正在游戏' : (isOnline ? '在线' : '离线')
    const subText = isPlaying ? escapeHtml(p.gameName || '未知游戏') : (isOnline ? '当前在线' : '离线')
    const elapsed = isPlaying && p.started ? escapeHtml(formatPlaytime(Date.now() - p.started)) : ''
    const avatarUrl = avatarUrls[index] ? escapeHtml(avatarUrls[index]) : 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" fill="%23223247"/><text x="32" y="38" font-size="24" fill="%2366c0f4" text-anchor="middle" font-family="sans-serif">?</text></svg>'
    
    return `<div class="player-card ${statusClass}">
      <div class="avatar-wrap">
        <img class="avatar" src="${avatarUrl}" alt="${name}" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2264%22 height=%2264%22><rect width=%2264%22 height=%2264%22 fill=%22%23223247%22/></svg>'">
        <span class="status-indicator"></span>
      </div>
      <div class="player-info">
        <div class="player-header">
          <span class="player-name" title="${name}">${name}</span>
          <span class="status-badge">${statusText}</span>
        </div>
        <div class="player-game">${subText}${elapsed ? ` · 已玩 ${elapsed}` : ''}</div>
        <div class="player-footer">
          <span class="code-label">好友码</span>
          <span class="code-val">${code}</span>
        </div>
      </div>
    </div>`
  }).join('')

  const onlineCount = players.filter(p => p.state > 0 || p.game).length
  const totalCount = players.length

  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<style>
:root {
  --bg: #101826;
  --card-bg: rgba(22, 33, 50, 0.85);
  --border: #263852;
  --text: #e7edf4;
  --muted: #8ea2be;
  --accent: #66c0f4;
  --playing-color: #a4d007;
  --playing-bg: rgba(164, 208, 7, 0.12);
  --playing-border: #4c6800;
  --online-color: #6dcff6;
  --online-bg: rgba(109, 207, 246, 0.12);
  --online-border: #235870;
  --offline-color: #8b98a5;
  --offline-bg: rgba(139, 152, 165, 0.08);
  --offline-border: #222d3d;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 580px;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Microsoft YaHei", sans-serif;
  padding: 24px;
}
.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
}
.title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}
.logo-icon {
  width: 28px;
  height: 28px;
  fill: var(--accent);
}
.title {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.5px;
  color: #fff;
}
.stat-pill {
  font-size: 13px;
  color: var(--muted);
  background: rgba(255, 255, 255, 0.06);
  padding: 4px 10px;
  border-radius: 12px;
  border: 1px solid var(--border);
}
.stat-pill b {
  color: var(--accent);
}
.list-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.player-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 18px;
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-radius: 12px;
  position: relative;
  overflow: hidden;
}
.player-card::before {
  content: "";
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 4px;
  background: var(--card-border-color, var(--offline-color));
}
.player-card.playing {
  --card-border-color: var(--playing-color);
  background: linear-gradient(90deg, rgba(164, 208, 7, 0.08) 0%, var(--card-bg) 60%);
  border-color: var(--playing-border);
}
.player-card.online {
  --card-border-color: var(--online-color);
  background: linear-gradient(90deg, rgba(109, 207, 246, 0.08) 0%, var(--card-bg) 60%);
  border-color: var(--online-border);
}
.player-card.offline {
  --card-border-color: var(--offline-color);
  border-color: var(--offline-border);
}
.avatar-wrap {
  position: relative;
  width: 54px;
  height: 54px;
  flex-shrink: 0;
}
.avatar {
  width: 54px;
  height: 54px;
  border-radius: 10px;
  object-fit: cover;
  background: #1e2837;
  display: block;
}
.player-card.playing .avatar {
  box-shadow: 0 0 0 2px var(--playing-color);
}
.player-card.online .avatar {
  box-shadow: 0 0 0 2px var(--online-color);
}
.player-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.player-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.player-name {
  font-size: 16px;
  font-weight: 600;
  color: #fff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.player-card.playing .player-name {
  color: #e3ffc2;
}
.player-card.online .player-name {
  color: #c9efff;
}
.status-badge {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 10px;
  font-weight: 500;
  white-space: nowrap;
}
.player-card.playing .status-badge {
  background: var(--playing-bg);
  color: var(--playing-color);
  border: 1px solid var(--playing-border);
}
.player-card.online .status-badge {
  background: var(--online-bg);
  color: var(--online-color);
  border: 1px solid var(--online-border);
}
.player-card.offline .status-badge {
  background: var(--offline-bg);
  color: var(--offline-color);
  border: 1px solid var(--offline-border);
}
.player-game {
  font-size: 13px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.player-card.playing .player-game {
  color: var(--playing-color);
  font-weight: 500;
}
.player-footer {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}
.code-label {
  font-size: 11px;
  color: #6a7c93;
}
.code-val {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  color: #8faec9;
  letter-spacing: 0.5px;
}
</style>
<body>
  <div class="header">
    <div class="title-wrap">
      <svg class="logo-icon" viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-10 10c0 4.7 3.2 8.6 7.6 9.7l2.8-4.1a3 3 0 0 1-.4-.6l-4.1 1.7a8.5 8.5 0 0 1-1.3-4.2c0-1.8.6-3.5 1.6-4.9l5 2.1a3.5 3.5 0 1 1 5.3 4.2l3.7 2.5A10 10 0 0 0 12 2zm3.5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>
      <span class="title">Steam 玩家状态列表</span>
    </div>
    <div class="stat-pill">在线 <b>${onlineCount}</b> / ${totalCount}</div>
  </div>
  <div class="list-container">
    ${itemsHtml}
  </div>
</body>
</html>`

  const page = await ctx.puppeteer.page()
  try {
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    const body = await page.$('body')
    if (!body) throw new Error('Steam 列表图片生成失败')
    return h.image(await body.screenshot({ type: 'png' }), 'image/png').toString()
  } finally {
    await page.close()
  }
}

export interface NoticeExtra {
  avatar?: string | undefined
  gameAppid?: string | undefined
  gameName?: string | undefined
}

export async function render(ctx: Context, message: string, image: boolean, extra?: NoticeExtra) {
  if (!image || !ctx.puppeteer) return h.text(message).toString()
  const escaped = message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const lines = escaped.split('\n').filter(Boolean)
  const title = lines[0] || 'Steam 消息'
  const rest = lines.slice(1)
  
  let badgeText = '消息'
  let accentColor = '#66c0f4'
  if (message.includes('开始游戏')) {
    badgeText = '开始游玩'
    accentColor = '#a4d007'
  } else if (message.includes('结束游戏')) {
    badgeText = '游戏结束'
    accentColor = '#6dcff6'
  } else if (message.includes('解锁成就')) {
    badgeText = '获得成就'
    accentColor = '#f3c84c'
  } else if (message.includes('新入库')) {
    badgeText = '游戏入库'
    accentColor = '#3ddc84'
  }

  let mediaHtml = ''
  if (extra?.gameAppid || extra?.avatar) {
    const thumbSrc = extra.gameAppid
      ? await fetchImage(ctx, `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${extra.gameAppid}/header.jpg`)
      : ''
    const avatarSrc = extra.avatar ? await fetchImage(ctx, extra.avatar) : ''

    const isGameNotice = message.includes('开始游戏') || message.includes('结束游戏')

    if (isGameNotice && extra.gameAppid) {
      const avatarOverlay = extra.avatar
        ? `<div class="notice-banner-avatar-wrap">
            <img class="notice-banner-avatar" src="${escapeHtml(avatarSrc)}" alt="Avatar" onerror="this.style.display='none'">
           </div>`
        : ''
      mediaHtml = `
        <div class="notice-banner-wrap">
          <img class="notice-banner-img" src="${escapeHtml(thumbSrc)}" alt="Game Banner" onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22460%22 height=%22215%22><rect width=%22460%22 height=%22215%22 fill=%22%23151d2a%22/></svg>'">
          ${avatarOverlay}
        </div>
      `
    } else {
      const thumbHtml = extra.gameAppid
        ? `<div class="notice-game-thumb-wrap">
            <img class="notice-game-thumb" src="${escapeHtml(thumbSrc)}" alt="Game" onerror="this.style.display='none'">
           </div>`
        : ''
      const avatarHtml = extra.avatar
        ? `<div class="notice-avatar-wrap">
            <img class="notice-avatar" src="${escapeHtml(avatarSrc)}" alt="Avatar" onerror="this.style.display='none'">
           </div>`
        : ''
      mediaHtml = `<div class="notice-media-row">${thumbHtml}${avatarHtml}</div>`
    }
  }

  const html = `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<style>
:root {
  --bg: #101826;
  --card-bg: rgba(22, 33, 50, 0.85);
  --border: rgba(66, 81, 104, 0.45);
  --text: #e7edf4;
  --muted: #aab8c8;
  --accent: ${accentColor};
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  width: 580px;
  background: radial-gradient(circle at top right, #1b2838 0%, #101826 100%);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  padding: 24px;
}
.notice-card {
  background: var(--card-bg);
  border: 1px solid var(--border);
  border-left: 5px solid var(--accent);
  border-radius: 14px;
  padding: 20px 24px;
  box-shadow: 0 10px 30px rgba(0,0,0,0.5);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.notice-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.brand-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}
.brand-icon {
  width: 22px;
  height: 22px;
  fill: var(--accent);
}
.brand-title {
  font-size: 15px;
  font-weight: 700;
  color: #fff;
  letter-spacing: 0.5px;
}
.notice-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 20px;
  background: rgba(255,255,255,0.08);
  color: var(--accent);
  border: 1px solid rgba(255,255,255,0.12);
}
.notice-banner-wrap {
  position: relative;
  width: 100%;
  height: 215px;
  border-radius: 10px;
  overflow: hidden;
  background: #151d2a;
  border: 1px solid rgba(102, 192, 244, 0.25);
  box-shadow: 0 8px 24px rgba(0,0,0,0.4);
}
.notice-banner-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.notice-banner-avatar-wrap {
  position: absolute;
  bottom: 12px;
  right: 12px;
  width: 52px;
  height: 52px;
  border-radius: 8px;
  overflow: hidden;
  background: #1e2837;
  border: 2px solid var(--accent);
  box-shadow: 0 4px 14px rgba(0,0,0,0.7);
}
.notice-banner-avatar {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.notice-media-row {
  display: flex;
  align-items: center;
  gap: 14px;
  background: rgba(10, 16, 26, 0.45);
  border: 1px solid rgba(255,255,255,0.06);
  border-radius: 10px;
  padding: 10px 12px;
}
.notice-game-thumb-wrap {
  width: 140px;
  height: 65px;
  border-radius: 6px;
  overflow: hidden;
  background: #151d2a;
  flex-shrink: 0;
  border: 1px solid rgba(102, 192, 244, 0.2);
}
.notice-game-thumb {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.notice-avatar-wrap {
  width: 56px;
  height: 56px;
  border-radius: 8px;
  overflow: hidden;
  background: #1e2837;
  flex-shrink: 0;
  border: 2px solid var(--accent);
  box-shadow: 0 0 10px rgba(0,0,0,0.4);
}
.notice-avatar {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.notice-main {
  font-size: 18px;
  font-weight: 700;
  color: #ffffff;
  line-height: 1.4;
}
.notice-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 14px;
  color: var(--muted);
  line-height: 1.5;
  background: rgba(10, 16, 26, 0.4);
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.05);
}
.notice-body-line {
  word-break: break-all;
}
</style>
<body>
  <div class="notice-card">
    <div class="notice-header">
      <div class="brand-wrap">
        <svg class="brand-icon" viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-10 10c0 4.7 3.2 8.6 7.6 9.7l2.8-4.1a3 3 0 0 1-.4-.6l-4.1 1.7a8.5 8.5 0 0 1-1.3-4.2c0-1.8.6-3.5 1.6-4.9l5 2.1a3.5 3.5 0 1 1 5.3 4.2l3.7 2.5A10 10 0 0 0 12 2zm3.5 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/></svg>
        <span class="brand-title">Steam 动态提醒</span>
      </div>
      <span class="notice-badge">${badgeText}</span>
    </div>
    ${mediaHtml}
    <div class="notice-main">${title}</div>
    ${rest.length ? `<div class="notice-body">${rest.map(r => `<div class="notice-body-line">${r}</div>`).join('')}</div>` : ''}
  </div>
</body>
</html>`

  const page = await ctx.puppeteer.page()
  try {
    await page.setContent(html)
    await page.evaluate(() => document.fonts.ready)
    const body = await page.$('body')
    if (!body) throw new Error('Steam 图片内容未生成')
    return h.image(await body.screenshot({ type: 'png' }), 'image/png').toString()
  } finally { await page.close() }
}
