'use strict'
const { h } = require('koishi')
const { fetchImage } = require('./cache')
const { friendCode } = require('./api')

const RASTER = /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ESC[ch])
const num = value => { const n = Number(value); return Number.isFinite(n) ? n : 0 }
const clampPct = value => Math.max(0, Math.min(100, num(value)))
const list = value => Array.isArray(value) ? value : []
const textOf = value => typeof value === 'string' ? value : value == null ? '' : String(value)
const cut = (value, max) => {
    const text = textOf(value)
    return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text
}

const fmtMinutes = value => {
    const mins = Math.max(0, Math.round(num(value)))
    return mins >= 60 ? `${Math.floor(mins / 60)} 小时 ${mins % 60} 分钟` : `${mins} 分钟`
}

const fmtDate = (value, withTime = false) => {
    const ms = num(value)
    if (!ms) return ''
    try {
        const date = new Date(ms)
        if (Number.isNaN(date.getTime())) return ''
        return date.toLocaleString('zh-CN', withTime
            ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }
            : { year: 'numeric', month: '2-digit', day: '2-digit' })
    } catch {
        return ''
    }
}

const playerStatus = player => {
    if (player?.game || player?.gameName) return { cls: 'playing', label: '游戏中', detail: textOf(player.gameName) || '正在游戏' }
    if (num(player?.state) > 0) return { cls: 'online', label: '在线', detail: '' }
    return { cls: 'offline', label: '离线', detail: '' }
}

async function safeImage(loader) {
    try {
        const src = typeof loader === 'function' ? await loader() : ''
        return typeof src === 'string' && RASTER.test(src) ? src : ''
    } catch {
        return ''
    }
}

const imgTag = (src, cls, alt) => RASTER.test(src) ? `<img class="${cls}" src="${esc(src)}" alt="${esc(cut(alt || '图片', 40))}">` : ''

async function portrait(payload, player) {
    const steam = player?.avatar && await safeImage(() => payload.fetchImage(player.avatar))
    if (steam) return steam
    return safeImage(async () => {
        const url = await player?.platformAvatar?.()
        return url && payload.fetchImage(url)
    })
}

const preview = (payload, id) => safeImage(() => /^\d{1,10}$/.test(id) && payload.fetchImage(cover(id)))

const initialTag = (name, cls) => {
    const first = Array.from(textOf(name).trim())[0] || '?'
    return `<div class="${cls} initial">${esc(first)}</div>`
}

const STYLE = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#0b141c}
body{font-family:"Microsoft YaHei","PingFang SC","Noto Sans SC","Segoe UI",Roboto,sans-serif;color:#e8eef4;line-height:1.45;-webkit-font-smoothing:antialiased}
.card{width:100%;margin:0;padding:22px 26px 24px;background:linear-gradient(180deg,#162430 0%,#101a23 100%);border-top:3px solid #66c0f4}
.kicker{font-size:12px;font-weight:700;letter-spacing:.08em;color:#66c0f4;margin-bottom:4px}
h1{margin:0;font-size:22px;line-height:1.35;font-weight:700;color:#f3f8fc;word-break:break-word;overflow-wrap:anywhere}
.sub{margin-top:4px;font-size:13px;color:#8fa6b8;word-break:break-word;overflow-wrap:anywhere}
.head{display:flex;align-items:center;gap:14px;min-width:0}
.grow{flex:1;min-width:0}
.avatar{width:56px;height:56px;border-radius:10px;object-fit:cover;border:1px solid #2b4258;background:#1b2a38;flex:none}
.avatar.sm{width:36px;height:36px;border-radius:8px}
.avatar.lg{width:84px;height:84px;border-radius:14px}
.initial{display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;color:#cfe8fa;background:linear-gradient(135deg,#24425c,#1a2c3b);border:1px solid #2b4258}
.initial.sm{font-size:15px}
.initial.lg{font-size:30px}
.banner{display:block;width:100%;height:150px;object-fit:cover;border-radius:10px;border:1px solid #293d50;margin-bottom:14px;background:#1b2a38}
.thumb{width:96px;height:54px;border-radius:8px;object-fit:cover;border:1px solid #2b4258;background:#1a2c3b;flex:none}
.badges{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}
.pill{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap;border:1px solid transparent}
.pill .dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.pill.playing{color:#beee11;background:rgba(190,238,17,.1);border-color:rgba(190,238,17,.3)}
.pill.online{color:#66c0f4;background:rgba(102,192,244,.12);border-color:rgba(102,192,244,.32)}
.pill.offline{color:#8fa6b8;background:rgba(143,166,184,.1);border-color:rgba(143,166,184,.24)}
.tag{display:inline-block;font-size:12px;padding:3px 9px;border-radius:6px;background:#223345;color:#b9cfdf;border:1px solid #2f465b;word-break:break-word}
.tag.more{color:#8fa6b8}
.stats{display:flex;gap:10px;margin-top:16px;flex-wrap:wrap}
.stat{flex:1;min-width:86px;background:#1b2a38;border:1px solid #293d50;border-radius:8px;padding:9px 12px}
.stat b{display:block;font-size:20px;line-height:1.25;color:#f2f7fb}
.stat span{font-size:12px;color:#8fa6b8}
.c-playing{color:#beee11 !important}
.c-online{color:#66c0f4 !important}
.c-offline{color:#9db4c6 !important}
.stack{display:flex;height:8px;border-radius:999px;overflow:hidden;background:#223345;margin-top:12px}
.stack i{display:block;height:100%}
.rows{display:flex;flex-direction:column;gap:8px;margin-top:14px}
.row{display:flex;align-items:center;gap:12px;background:#1b2a38;border:1px solid #293d50;border-radius:8px;padding:10px 12px;min-width:0}
.row-top{display:flex;align-items:center;justify-content:space-between;gap:10px;min-width:0}
.name{font-size:14px;font-weight:600;color:#eef5fb;word-break:break-word;overflow-wrap:anywhere;min-width:0}
.mins{font-size:13px;font-weight:600;color:#b9e3ff;white-space:nowrap;flex:none}
.meta{font-size:12px;color:#8fa6b8;word-break:break-all;overflow-wrap:anywhere;margin-top:2px}
.mono{font-family:Consolas,"Cascadia Mono",monospace;font-size:12px}
.rank-no{width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;background:#223345;color:#b9cfdf;flex:none}
.rank-no.top1{background:linear-gradient(135deg,#f2c94c,#c9971b);color:#20180a}
.rank-no.top2{background:linear-gradient(135deg,#d7e0e8,#98a9b8);color:#16202a}
.rank-no.top3{background:linear-gradient(135deg,#d99a62,#a8652e);color:#21140a}
.bar{height:6px;border-radius:999px;background:#223345;overflow:hidden;margin-top:6px}
.bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#3d7fae,#66c0f4)}
.bar.rank i{background:linear-gradient(90deg,#c9971b,#f2c94c)}
.bar.ach i{background:linear-gradient(90deg,#5ba32b,#beee11)}
.empty{margin-top:16px;padding:24px 16px;text-align:center;border:1px dashed #2f465b;border-radius:10px;background:#14212c;color:#8fa6b8;font-size:13px}
.empty b{display:block;font-size:15px;color:#dce9f3;margin-bottom:4px;font-weight:600}
.empty.small{padding:14px 12px;margin-top:8px}
.omit{margin-top:10px;padding:8px 10px;text-align:center;font-size:12px;color:#9db4c6;background:#14212c;border:1px solid #293d50;border-radius:8px}
.notice-title{font-size:20px;font-weight:700;line-height:1.4;color:#f3f8fc;word-break:break-word;overflow-wrap:anywhere}
.notice-body{margin-top:12px;padding:12px 14px;background:#1b2a38;border:1px solid #293d50;border-left:3px solid #66c0f4;border-radius:8px;white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;font-size:14px;line-height:1.7;color:#d6e4ef}
.info{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin-top:16px}
.info div{background:#1b2a38;border:1px solid #293d50;border-radius:8px;padding:10px 12px;min-width:0}
.info span{display:block;font-size:11px;color:#8fa6b8;margin-bottom:3px}
.info b{font-size:14px;font-weight:600;color:#eef5fb;word-break:break-all;overflow-wrap:anywhere}
.game-box{margin-top:12px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:rgba(190,238,17,.07);border:1px solid rgba(190,238,17,.25);border-radius:8px;padding:10px 12px}
.game-box span{font-size:12px;color:#b9d49a}
.game-box b{font-size:14px;color:#dff59a;word-break:break-word;overflow-wrap:anywhere}
.progress{margin-top:16px;padding:12px 14px;background:#1b2a38;border:1px solid #293d50;border-radius:10px}
.progress-head{display:flex;align-items:center;justify-content:space-between;font-size:13px;color:#b9cfdf}
.progress-head b{color:#beee11;font-size:15px}
.progress-foot{display:flex;align-items:center;justify-content:space-between;font-size:12px;color:#8fa6b8;margin-top:6px}
.ach-icon{width:30px;height:30px;border-radius:50%;background:rgba(91,163,43,.18);border:1px solid rgba(190,238,17,.35);color:#beee11;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex:none}
.desc{margin-top:10px;font-size:13px;line-height:1.65;color:#c4d4e0;word-break:break-word;overflow-wrap:anywhere}
.meta-line{margin-top:8px;font-size:12px;color:#8fa6b8;word-break:break-word;overflow-wrap:anywhere}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.price-main{display:flex;align-items:center;gap:12px;margin-top:14px;flex-wrap:wrap}
.price-now{font-size:28px;font-weight:800;line-height:1.2;color:#beee11;word-break:break-word}
.price-free{font-size:26px;font-weight:800;line-height:1.2;color:#beee11}
.price-old{font-size:14px;color:#8fa6b8;text-decoration:line-through}
.price-muted{font-size:18px;font-weight:600;color:#8fa6b8}
.cut{background:#beee11;color:#16210b;font-size:12px;font-weight:800;padding:3px 8px;border-radius:5px;white-space:nowrap}
.section-title{font-size:13px;font-weight:700;color:#9fc3dc;margin-top:18px;margin-bottom:4px}
.region{display:flex;align-items:center;gap:10px;padding:8px 12px;background:#1b2a38;border:1px solid #293d50;border-radius:8px;margin-top:6px;flex-wrap:wrap;min-width:0}
.region .label{width:44px;font-size:12px;color:#8fa6b8;flex:none}
.region .p{font-size:14px;font-weight:600;color:#eef5fb;word-break:break-word}
.region .old{font-size:12px;color:#8fa6b8;text-decoration:line-through}
.region .spacer{flex:1}
.discount-bar{width:88px;height:5px;border-radius:999px;background:#223345;overflow:hidden;flex:none}
.discount-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#5ba32b,#beee11)}
.low{margin-top:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;background:rgba(102,192,244,.08);border:1px solid rgba(102,192,244,.3);border-radius:8px;padding:10px 12px;flex-wrap:wrap}
.low span{font-size:12px;color:#9fc3dc}
.low b{font-size:14px;color:#8fd3ff;word-break:break-word}
.warn{margin-top:10px;padding:8px 12px;font-size:12px;color:#f2c94c;background:rgba(242,201,76,.08);border:1px solid rgba(242,201,76,.28);border-radius:8px;word-break:break-word}
.foot{margin-top:16px;padding-top:12px;border-top:1px solid #243748;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:11px;color:#7d95a8}
.url{font-family:Consolas,"Cascadia Mono",monospace;word-break:break-all}
`

const renderPage = (kind, body) => `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="color-scheme" content="dark"><title>Steam</title><style>${STYLE}</style></head><body><main class="card k-${kind}">${body}</main></body></html>`

async function renderNoticeBody(payload) {
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {}
    const [avatar, banner] = await Promise.all([portrait(payload, data), preview(payload, data.gameAppid)])
    const lines = textOf(payload.text).split('\n')
    const title = cut(lines.shift() || 'Steam 通知', 160)
    const body = cut(lines.join('\n').trim(), 1200)
    const games = list(data.games).filter(game => game && typeof game === 'object')
    const MAX = 30
    const shown = games.slice(0, MAX)
    const omitted = games.length - shown.length
    const gameRows = (await Promise.all(shown.map(async game => {
        const name = textOf(game.name).trim() || `AppID ${textOf(game.appid) || '未知'}`
        return `<div class="row">
${imgTag(await preview(payload, game.appid), 'thumb', name)}
<div class="grow"><div class="name">${esc(cut(name, 60))}</div></div>
</div>`
    }))).join('')
    const content = games.length
        ? `<div class="rows">${gameRows}</div>${omitted > 0 ? `<div class="omit">另有 ${omitted} 款游戏未显示</div>` : ''}`
        : body ? `<div class="notice-body">${esc(body)}</div>` : ''
    return `${banner ? imgTag(banner, 'banner', '游戏封面') : ''}
<div class="head">
${avatar ? imgTag(avatar, 'avatar', '头像') : data.name ? initialTag(data.name, 'avatar') : ''}
<div class="grow">
<div class="kicker">Steam 通知</div>
<div class="notice-title">${esc(title)}</div>
${data.gameName ? `<div class="badges"><span class="tag">${esc(cut(data.gameName, 80))}</span></div>` : ''}
</div>
</div>
${content}`
}

async function renderListBody(payload) {
    const players = list(payload.data).filter(item => item && typeof item === 'object')
    const total = players.length
    const header = `<div class="kicker">Steam 监控</div><div class="head"><div class="grow"><h1>监控列表</h1><div class="sub">共 ${total} 人</div></div></div>`
    if (!total) {
        return `${header}<div class="empty"><b>本群暂无监控</b>使用 steam addid 好友码 添加监控用户</div>`
    }
    const counts = { playing: 0, online: 0, offline: 0 }
    for (const player of players) counts[playerStatus(player).cls]++
    const width = count => (count / total * 100).toFixed(1)
    const MAX = 20
    const shown = players.slice(0, MAX)
    const rows = (await Promise.all(shown.map(async player => {
        const [photo, game] = await Promise.all([portrait(payload, player), preview(payload, player.game)])
        const st = playerStatus(player)
        const display = textOf(player.nickname).trim() || textOf(player.name).trim() || '未知用户'
        const avatar = imgTag(photo, 'avatar sm', display) || initialTag(display, 'avatar sm')
        const bits = []
        if (st.cls === 'playing' && st.detail) bits.push(st.detail)
        const realName = textOf(player.name).trim()
        if (realName && realName !== display) bits.push(realName)
        if (player.steamid) bits.push(textOf(player.steamid))
        const meta = bits.map(bit => esc(cut(bit, 60))).join(' · ')
        return `<div class="row">
${avatar}
<div class="grow">
<div class="row-top"><span class="name">${esc(cut(display, 40))}</span><span class="pill ${st.cls}"><i class="dot"></i>${esc(st.label)}</span></div>
${meta ? `<div class="meta">${meta}</div>` : ''}
</div>
${imgTag(game, 'thumb', player.gameName)}
</div>`
    }))).join('')
    const omitted = total - shown.length
    return `${header}
<div class="stats">
<div class="stat"><b class="c-playing">${counts.playing}</b><span>游戏中</span></div>
<div class="stat"><b class="c-online">${counts.online}</b><span>在线</span></div>
<div class="stat"><b class="c-offline">${counts.offline}</b><span>离线</span></div>
</div>
<div class="stack">${counts.playing ? `<i style="width:${width(counts.playing)}%;background:#8fc31f"></i>` : ''}${counts.online ? `<i style="width:${width(counts.online)}%;background:#66c0f4"></i>` : ''}${counts.offline ? `<i style="width:${width(counts.offline)}%;background:#4a6277"></i>` : ''}</div>
<div class="rows">${rows}</div>
${omitted > 0 ? `<div class="omit">另有 ${omitted} 人未显示</div>` : ''}`
}

async function renderProfileBody(payload) {
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {}
    const st = playerStatus(data)
    const name = textOf(data.nickname || data.name).trim() || '未知用户'
    const [avatar, banner] = await Promise.all([portrait(payload, data), preview(payload, data.game)])
    const info = [
        ['SteamID', textOf(data.steamid) || '—'],
        ['好友码', data.steamid ? friendCode(textOf(data.steamid)) : '—'],
        ['当前状态', st.label],
        ['最近在线', fmtDate(data.lastOnline, true) || '未知'],
    ].map(([label, value]) => `<div><span>${esc(label)}</span><b>${esc(cut(value, 90))}</b></div>`).join('')
    return `${imgTag(banner, 'banner', data.gameName)}<div class="head">
${avatar ? imgTag(avatar, 'avatar lg', name) : initialTag(name, 'avatar lg')}
<div class="grow">
<div class="kicker">Steam 资料</div>
<h1>${esc(cut(name, 60))}</h1>
<div class="badges"><span class="pill ${st.cls}"><i class="dot"></i>${esc(st.label)}</span></div>
</div>
</div>
${st.cls === 'playing' ? `<div class="game-box"><span>当前游戏</span><b>${esc(cut(st.detail, 90))}</b></div>` : ''}
<div class="info">${info}</div>`
}

async function renderRankBody(payload) {
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {}
    const title = cut(textOf(data.title) || 'Steam 游玩排行榜', 120)
    const items = list(data.items).filter(item => item && typeof item === 'object')
        .slice().sort((a, b) => num(b.minutes) - num(a.minutes))
    const totalMinutes = items.reduce((sum, item) => sum + Math.max(0, num(item.minutes)), 0)
    const header = `<div class="kicker">Steam 排行</div><h1>${esc(title)}</h1><div class="sub">共 ${items.length} 人 · 累计 ${esc(fmtMinutes(totalMinutes))}</div>`
    if (!items.length) {
        return `${header}<div class="empty"><b>暂无已结算记录</b>完成一次游戏后即可上榜</div>`
    }
    const MAX = 20
    const shown = items.slice(0, MAX)
    const maxMinutes = Math.max(0, ...shown.map(item => Math.max(0, num(item.minutes))))
    const rows = (await Promise.all(shown.map(async (item, index) => {
        const mins = Math.max(0, num(item.minutes))
        const pct = maxMinutes > 0 ? clampPct(mins / maxMinutes * 100) : 0
        const name = textOf(item.name).trim() || textOf(item.steamid).trim() || '未知用户'
        const medal = index < 3 ? ` top${index + 1}` : ''
        const photo = await portrait(payload, item)
        return `<div class="row">
<div class="rank-no${medal}">${index + 1}</div>
${imgTag(photo, 'avatar sm', name) || initialTag(name, 'avatar sm')}
<div class="grow">
<div class="row-top"><span class="name">${esc(cut(name, 50))}</span><span class="mins">${esc(fmtMinutes(mins))}</span></div>
<div class="bar rank"><i style="width:${pct.toFixed(1)}%"></i></div>
</div>
</div>`
    }))).join('')
    const omitted = items.length - shown.length
    return `${header}<div class="rows">${rows}</div>${omitted > 0 ? `<div class="omit">另有 ${omitted} 人未显示</div>` : ''}`
}

async function renderLibraryBody(payload) {
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {}
    const player = data.player && typeof data.player === 'object' ? data.player : {}
    const games = list(data.games).filter(game => game && typeof game === 'object')
        .slice().sort((a, b) => num(b.minutes) - num(a.minutes))
    const total = games.length
    const totalMinutes = games.reduce((sum, game) => sum + Math.max(0, num(game.minutes)), 0)
    const playerName = textOf(player.nickname || player.name).trim() || '未知用户'
    const hero = await portrait(payload, player)
    const MAX = 30
    const shown = games.slice(0, MAX)
    const omitted = total - shown.length
    const header = `<div class="head">
${hero ? imgTag(hero, 'avatar', playerName) : initialTag(playerName, 'avatar')}
<div class="grow">
<div class="kicker">Steam 游戏库</div>
<h1>${esc(cut(playerName, 50))} 的游戏库</h1>
<div class="sub">共 ${total} 款 · 总时长 ${esc(fmtMinutes(totalMinutes))}${omitted > 0 ? ` · 显示前 ${shown.length} 款` : ''}</div>
</div>
</div>`
    if (!total) {
        return `${header}<div class="empty"><b>游戏库为空或不可见</b>请确认 Steam 游戏详情已设为公开</div>`
    }
    const maxMinutes = Math.max(0, ...shown.map(game => Math.max(0, num(game.minutes))))
    const rows = (await Promise.all(shown.map(async (game, index) => {
        const mins = Math.max(0, num(game.minutes))
        const pct = maxMinutes > 0 ? clampPct(mins / maxMinutes * 100) : 0
        const name = textOf(game.name).trim() || `AppID ${textOf(game.appid) || '未知'}`
        const appid = textOf(game.appid)
        return `<div class="row">
${imgTag(await preview(payload, appid), 'thumb', name)}
<div class="rank-no">${index + 1}</div>
<div class="grow">
<div class="row-top"><span class="name">${esc(cut(name, 50))}</span><span class="mins">${esc(fmtMinutes(mins))}</span></div>
<div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div>
${appid ? `<div class="meta">AppID ${esc(cut(appid, 20))}</div>` : ''}
</div>
</div>`
    }))).join('')
    return `${header}<div class="rows">${rows}</div>${omitted > 0 ? `<div class="omit">另有 ${omitted} 款游戏未显示</div>` : ''}`
}

async function renderAchievementsBody(payload) {
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {}
    const playerName = textOf(data.player?.name ?? data.player).trim() || '未知玩家'
    const gameName = textOf(data.game?.name ?? data.game).trim() || 'Steam 成就'
    const [photo, banner] = await Promise.all([portrait(payload, data.player), preview(payload, data.game?.appid)])
    const achievements = list(data.achievements).filter(item => item && typeof item === 'object')
    const total = achievements.length
    const unlocked = achievements.filter(item => item.unlocked)
        .slice().sort((a, b) => num(b.time) - num(a.time))
    const unlockedCount = unlocked.length
    const lockedCount = total - unlockedCount
    const pct = total ? clampPct(unlockedCount / total * 100) : 0
    const header = `${imgTag(banner, 'banner', gameName)}<div class="head">
${imgTag(photo, 'avatar', playerName) || initialTag(playerName, 'avatar')}
<div class="grow">
<div class="kicker">Steam 成就</div><h1>${esc(cut(gameName, 100))}</h1><div class="sub">${esc(cut(playerName, 40))} · 已解锁 ${unlockedCount} / ${total}</div>
</div>
</div>`
    if (!total) {
        return `${header}<div class="empty"><b>该游戏暂无成就</b>当前账号或游戏没有可显示的成就数据</div>`
    }
    const progress = `<div class="progress">
<div class="progress-head"><span>成就进度</span><b>${Math.round(pct)}%</b></div>
<div class="bar ach"><i style="width:${pct.toFixed(1)}%"></i></div>
<div class="progress-foot"><span>已解锁 ${unlockedCount}</span><span>未解锁 ${lockedCount}</span></div>
</div>`
    if (!unlockedCount) {
        return `${header}${progress}<div class="empty"><b>暂未解锁任何成就</b>该游戏共有 ${lockedCount} 个成就待解锁</div>`
    }
    const MAX = 20
    const shown = unlocked.slice(0, MAX)
    const omitted = unlockedCount - shown.length
    const rows = shown.map(item => {
        const date = item.time ? fmtDate(num(item.time) * 1000) : ''
        const name = textOf(item.name).trim() || textOf(item.id).trim() || '未命名成就'
        return `<div class="row">
<div class="ach-icon">✓</div>
<div class="grow">
<div class="name">${esc(cut(name, 70))}</div>
${date ? `<div class="meta">解锁于 ${esc(date)}</div>` : ''}
</div>
</div>`
    }).join('')
    return `${header}${progress}<div class="rows">${rows}</div>${omitted > 0 ? `<div class="omit">另有 ${omitted} 个已解锁成就未显示</div>` : ''}`
}

async function renderPriceBody(payload) {
    const data = payload.data && typeof payload.data === 'object' ? payload.data : {}
    const banner = await safeImage(payload.picture) || await preview(payload, data.appid)
    const title = cut(textOf(data.title) || 'Steam 商店', 120)
    const description = textOf(data.description).trim()
    const metaParts = []
    if (textOf(data.developers).trim()) metaParts.push(`开发商 ${cut(textOf(data.developers).trim(), 80)}`)
    if (textOf(data.publishers).trim()) metaParts.push(`发行商 ${cut(textOf(data.publishers).trim(), 80)}`)
    if (textOf(data.releaseDate).trim()) metaParts.push(`发行日期 ${cut(textOf(data.releaseDate).trim(), 40)}`)
    const tags = list(data.tags).map(textOf).filter(Boolean)
    const MAX_TAGS = 8
    const shownTags = tags.slice(0, MAX_TAGS)
    const moreTags = tags.length - shownTags.length
    const tagsHtml = tags.length
        ? `<div class="tags">${shownTags.map(tag => `<span class="tag">${esc(cut(tag, 20))}</span>`).join('')}${moreTags > 0 ? `<span class="tag more">+${moreTags}</span>` : ''}</div>`
        : ''
    let priceBlock
    if (data.isFree) {
        priceBlock = `<div class="price-main"><span class="price-free">免费</span></div>`
    } else if (data.mainPrice && typeof data.mainPrice === 'object') {
        const current = textOf(data.mainPrice.current)
        const regular = textOf(data.mainPrice.regular)
        const discount = Math.round(clampPct(data.mainPrice.discountPercent))
        priceBlock = `<div class="price-main"><span class="price-now">${esc(cut(current || '暂无价格', 24))}</span>${regular ? `<span class="price-old">${esc(cut(regular, 24))}</span>` : ''}${discount > 0 ? `<span class="cut">-${discount}%</span>` : ''}</div>`
    } else {
        priceBlock = `<div class="price-main"><span class="price-muted">暂无价格</span></div>`
    }
    const regions = list(data.regions).filter(region => region && typeof region === 'object')
    const MAX_REGIONS = 8
    const shownRegions = regions.slice(0, MAX_REGIONS)
    const omittedRegions = regions.length - shownRegions.length
    let regionsHtml = `<div class="empty small"><b>暂无地区价格信息</b></div>`
    if (regions.length) {
        const regionRows = shownRegions.map(region => {
            const label = textOf(region.label) || textOf(region.country).toUpperCase() || '地区'
            const price = textOf(region.price) || '暂无价格'
            const regular = textOf(region.regular)
            const discount = Math.round(clampPct(region.cut))
            return `<div class="region">
<span class="label">${esc(cut(label, 12))}</span>
<span class="p">${esc(cut(price, 24))}</span>
${regular ? `<span class="old">${esc(cut(regular, 24))}</span>` : ''}
${discount > 0 ? `<span class="cut">-${discount}%</span><span class="spacer"></span><span class="discount-bar"><i style="width:${discount}%"></i></span>` : ''}
</div>`
        }).join('')
        regionsHtml = `${regionRows}${omittedRegions > 0 ? `<div class="omit">另有 ${omittedRegions} 个地区未显示</div>` : ''}`
    }
    const low = data.itadLow && typeof data.itadLow === 'object' ? data.itadLow : null
    const lowText = low ? `${num(low.amount)} ${textOf(low.currency)}`.trim() : ''
    const itadError = textOf(data.itadError).trim()
    const appid = textOf(data.appid).trim()
    const storeUrl = appid ? `https://store.steampowered.com/app/${encodeURIComponent(cut(appid, 40))}/` : ''
    return `${banner ? imgTag(banner, 'banner', title) : ''}
<div class="kicker">Steam 商店</div>
<h1>${esc(title)}</h1>
${metaParts.length ? `<div class="meta-line">${metaParts.map(esc).join(' · ')}</div>` : ''}
${tagsHtml}
${description ? `<div class="desc">${esc(cut(description, 420))}</div>` : ''}
${priceBlock}
<div class="section-title">地区价格</div>
${regionsHtml}
${lowText ? `<div class="low"><span>历史低价（ITAD）</span><b>${esc(cut(lowText, 40))}</b></div>` : ''}
${itadError ? `<div class="warn">${esc(cut(itadError, 160))}</div>` : ''}
<div class="foot"><span>Steam 商店</span>${storeUrl ? `<span class="url">${esc(storeUrl)}</span>` : ''}</div>`
}

exports.buildHtml = async payload => {
    const input = payload && typeof payload === 'object' ? payload : {}
    const kinds = ['notice', 'list', 'profile', 'rank', 'library', 'achievements', 'price']
    const kind = kinds.includes(input.kind) ? input.kind : 'notice'
    let body
    switch (kind) {
        case 'list': body = await renderListBody(input); break
        case 'profile': body = await renderProfileBody(input); break
        case 'rank': body = await renderRankBody(input); break
        case 'library': body = await renderLibraryBody(input); break
        case 'achievements': body = await renderAchievementsBody(input); break
        case 'price': body = await renderPriceBody(input); break
        default: body = await renderNoticeBody(input)
    }
    return renderPage(kind, body)
}

async function card(ctx, image, payload) {
    const fallback = h.text(payload.text)
    if (!image || !ctx.puppeteer) return fallback
    try {
        const images = new Map()
        const load = url => {
            if (!images.has(url)) images.set(url, fetchImage(ctx, url))
            return images.get(url)
        }
        const html = await exports.buildHtml({ ...payload, picture: () => payload.url && load(payload.url), fetchImage: load })
        const page = await ctx.puppeteer.page()
        try {
            await page.setViewport({ width: 520, height: 64, deviceScaleFactor: 2 })
            await page.setContent(html, { timeout: 12000 })
            return h.image(Buffer.from(await page.screenshot({ fullPage: true })), 'image/png')
        } finally {
            await page.close()
        }
    } catch {
        return fallback
    }
}

const status = p => `${p.nickname || p.name}：${p.gameName || (p.state ? '在线' : '离线')}`
const cover = id => id && `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`
exports.formatPlaytime = ms => `${Math.floor(ms / 3600000)} 小时 ${Math.floor(ms / 60000) % 60} 分钟`
exports.render = (ctx, text, image, data) => card(ctx, image, { kind: 'notice', data, text })
exports.renderList = (ctx, data, image) => card(ctx, image, {
    kind: 'list', data, url: data[0]?.avatar, text: data.map(p => `${status(p)} (${p.steamid})`).join('\n') || '本群暂无监控',
})
exports.renderProfileCard = (ctx, data, image) => card(ctx, image, {
    kind: 'profile', data, url: data.avatar, text: `${status(data)}\nSteamID：${data.steamid}\n好友码：${friendCode(data.steamid)}`,
})
exports.renderRankCard = (ctx, title, items, image) => card(ctx, image, {
    kind: 'rank', data: { title, items }, text: title + '\n' + (items.map((p, i) => `${i + 1}. ${p.name} ${p.minutes} 分钟`).join('\n') || '暂无已结算记录'),
})
exports.renderMyGamesCard = (ctx, games, image, player) => {
    const top = games.toSorted((a, b) => b.minutes - a.minutes).slice(0, 50)
    const text = [`${player.name} 的游戏库（${games.length} 款）`, ...top.map(g => `${g.name} ${g.minutes} 分钟 [${g.appid}]`)].join('\n')
    return card(ctx, image, { kind: 'library', data: { games, player }, text })
}
exports.renderAchievements = (ctx, player, game, achievements, image) => {
    const unlocked = achievements.filter(a => a.unlocked).sort((a, b) => b.time - a.time)
    const text = [`${player?.name ?? player} · ${game?.name ?? game} ${unlocked.length}/${achievements.length}`, ...unlocked.slice(0, 30).map(a => a.name)].join('\n')
    return card(ctx, image, { kind: 'achievements', data: { player, game, achievements }, text })
}
exports.renderPriceCard = (ctx, data, image) => {
    const text = [data.title, data.description, data.isFree ? '免费' : data.mainPrice?.current,
        ...data.regions.map(r => `${r.label} ${r.price}${r.cut ? ` (-${r.cut}%)` : ''}`),
        data.itadLow && `历史低价 ${data.itadLow.amount} ${data.itadLow.currency}`,
        `https://store.steampowered.com/app/${data.appid}/`].filter(Boolean).join('\n')
    return card(ctx, image, { kind: 'price', data, text, url: data.headerImage || cover(data.appid) })
}
