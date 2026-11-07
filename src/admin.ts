import type { Context } from 'koishi'
import type { Monitor } from './monitor'
import { object, text } from './api'

export async function manage(ctx: Context, monitor: Monitor, input: unknown) {
  const data = object(input)
  const action = text(data.action)
  const id = text(data.id)
  const group = (await ctx.database.get('steam_group', { id }))[0]
  switch (action) {
    case 'blocks':
      return { blocks: await ctx.database.get('steam_block', {}) }
    case 'block-add':
    case 'block-delete': {
      const kind = text(data.kind), value = text(data.value)
      if (!['game', 'achievement'].includes(kind) || !/^\d+$/.test(value)) throw new Error('请选择黑名单类型并填写 AppID')
      if (action === 'block-add') await ctx.database.upsert('steam_block', [{ id: `${kind}:${value}`, kind, value }])
      else await ctx.database.remove('steam_block', { id: `${kind}:${value}` })
      break
    }
    case 'binding': {
      if (typeof data.watch !== 'number' || !Number.isInteger(data.watch)) throw new Error('无效订阅编号')
      await ctx.database.set('steam_watch', { id: data.watch }, { owner: text(data.owner), nickname: text(data.nickname) })
      break
    }
    case 'group-add': {
      const platform = text(data.platform), channel = text(data.channel), bot = text(data.bot)
      if (!platform || !channel || !bot) throw new Error('平台、频道和机器人不能为空')
      const key = `${platform}:${channel}`
      if ((await ctx.database.get('steam_group', { id: key })).length) throw new Error('频道已存在')
      await ctx.database.create('steam_group', { id: key, platform, channel, bot, enabled: true, achievements: true, owned: true, rank: false, lastRank: '' })
      break
    }
    case 'copy': {
      if (!group || !text(data.target)) throw new Error('请选择来源群并输入目标频道')
      const channel = text(data.target)
      const watches = await ctx.database.get('steam_watch', { platform: group.platform, channel: group.channel })
      const existing = await ctx.database.get('steam_watch', { platform: group.platform, channel })
      if (new Set([...watches, ...existing].map(row => row.steamid)).size > monitor.config.maxGroupSize) throw new Error('目标群超过人数上限')
      const target = `${group.platform}:${channel}`
      if (!(await ctx.database.get('steam_group', { id: target })).length) await ctx.database.create('steam_group', { ...group, id: target, channel })
      for (const watch of watches) {
        await ctx.database.upsert('steam_watch', [{ platform: watch.platform, channel, bot: group.bot, steamid: watch.steamid, owner: watch.owner, nickname: watch.nickname }], ['platform', 'channel', 'steamid'])
      }
      break
    }
    case 'clear':
    case 'group-delete':
    case 'clear-all': {
      if (data.confirm !== 'confirm') throw new Error('请填写 confirm 确认')
      if (action !== 'clear-all' && !group) throw new Error('群不存在')
      await ctx.database.remove('steam_watch', group && action !== 'clear-all' ? { platform: group.platform, channel: group.channel } : {})
      if (action === 'group-delete') {
        await ctx.database.remove('steam_group', { id })
        await ctx.database.remove('steam_notification', { channel: id })
      }
      break
    }
    case 'sync': {
      if (!group) throw new Error('请选择群')
      const watches = await ctx.database.get('steam_watch', { platform: group.platform, channel: group.channel })
      if (watches.length) await ctx.database.set('steam_state', { steamid: watches.map(row => row.steamid) }, { ownedAt: 0, next: 0 })
      break
    }
    case 'refresh':
      await ctx.database.set('steam_state', {}, { next: 0 })
      break
    case 'test':
      return { players: await monitor.api.players([await monitor.api.resolve(text(data.steamid))]) }
    case 'group-config': {
      if (!group) throw new Error('群不存在')
      const update: Partial<import('./model').Group> = {}
      if ('maxSize' in data && typeof data.maxSize === 'number' && data.maxSize > 0) update.maxSize = data.maxSize
      if ('quietStart' in data && typeof data.quietStart === 'number' && data.quietStart >= 0) update.quietStart = data.quietStart
      if ('quietEnd' in data && typeof data.quietEnd === 'number' && data.quietEnd >= 0) update.quietEnd = data.quietEnd
      if ('notifyPresence' in data && typeof data.notifyPresence === 'boolean') update.notifyPresence = data.notifyPresence
      if ('image' in data && typeof data.image === 'boolean') update.image = data.image
      await ctx.database.set('steam_group', { id }, update)
      break
    }
    default: throw new Error('未知管理操作')
  }
  return { ok: true }
}

export const adminPage = `<div class="shell"><section class="card"><h2>管理中心</h2><p class="hint">订阅与绑定、群管理、推送、黑名单、维护。清空订阅不删除游玩历史。</p>
<form id="adminform">
<div class="field"><label>操作</label><select id="operation">
<option value="binding">修改订阅绑定 / 备注</option><option value="group-add">新增群</option><option value="copy">复制群订阅到推送频道</option><option value="sync">刷新本群游戏库</option><option value="refresh">安排全局重新采集</option><option value="blocks">查看黑名单</option><option value="block-add">添加黑名单</option><option value="block-delete">删除黑名单</option><option value="test">测试 Steam 账号 / API</option><option value="clear">清空本群订阅</option><option value="group-delete">删除群及订阅</option><option value="clear-all">清空全部订阅</option></select></div>
<div id="adminfields" class="form-row"></div>
<div class="form-actions"><button class="btn primary">执行</button></div>
</form><pre id="adminresult" role="status"></pre>
<h3>插件设置与命令权限</h3><p class="hint">API Key、轮询、静默时段、图片、日报时间、游戏简称、跨群查看与调试模式通过下方设置或 Koishi 插件配置页持久保存；命令权限通过 Koishi 指令管理配置。</p>
<div class="card" style="margin-top:14px;background:var(--surface2)">
  <div class="toolbar"><div><h2>全局插件设置</h2><p class="hint">即时生效并持久保存至数据库，留空密钥保持不变</p></div></div>
  <form id="settingsform">
    <div class="form-row">
      <div class="field"><label>Steam API Key</label><input id="set-apiKey" type="password" autocomplete="off"></div>
      <div class="field"><label>ITAD API Key（可选）</label><input id="set-itadKey" type="password" autocomplete="off"></div>
      <div class="field"><label>轮询间隔（秒，默认 60）</label><input id="set-interval" type="number" min="0"></div>
      <div class="field"><label>退出确认等待（秒）</label><input id="set-quitDelay" type="number" min="0"></div>
      <div class="field"><label>默认每群人数上限</label><input id="set-maxGroupSize" type="number" min="1" max="100"></div>
      <div class="field"><label>时区 UTC 偏移</label><input id="set-timezone" type="number" min="-12" max="14"></div>
      <div class="field"><label>日报发送小时</label><input id="set-rankHour" type="number" min="0" max="23"></div>
      <div class="field"><label>静默开始小时</label><input id="set-quietStart" type="number" min="0" max="23"></div>
      <div class="field"><label>静默结束小时</label><input id="set-quietEnd" type="number" min="0" max="23"></div>
      <div class="field"><label>游戏库检测间隔（秒）</label><input id="set-ownedInterval" type="number" min="300"></div>
      <div class="field"><label>上线/离线通知</label><input id="set-notifyPresence" type="checkbox"></div>
      <div class="field"><label>入库通知（新游戏入库播报）</label><input id="set-ownedNotify" type="checkbox"></div>
      <div class="field"><label>成就通知（解锁成就播报）</label><input id="set-achievementNotify" type="checkbox"></div>
      <div class="field"><label>发送图片卡片</label><input id="set-image" type="checkbox"></div>
      <div class="field"><label>允许普通跨群查看 (alllist/allrank)</label><input id="set-allowCrossGroupInspect" type="checkbox"></div>
      <div class="field"><label>调试模式 (开启打印排查日志)</label><input id="set-debug" type="checkbox"></div>
    </div>
    <div class="field"><label>游戏简称（每行一条：简称=AppID 或 完整名）</label><textarea id="set-gameAliases" rows="5" spellcheck="false" style="width:100%;background:var(--surface);border:1px solid var(--border-strong);border-radius:var(--radius-sm);color:var(--text);padding:8px 10px"></textarea></div>
    <div class="form-actions"><button class="btn primary">保存全局设置</button><span id="settings-status" class="hint" role="status" style="margin-left:12px"></span></div>
  </form>
</div>
<a class="link" href="/plugins" target="_top">打开 Koishi 插件配置</a> · <a class="link" href="/commands" target="_top">打开指令管理</a></section></div>
<script>
const fields={binding:['watch','owner','nickname'],'group-add':['platform','channel','bot'],copy:['id','target'],sync:['id'],refresh:[],blocks:[],'block-add':['kind','value'],'block-delete':['kind','value'],test:['steamid'],clear:['id','confirm'],'group-delete':['id','confirm'],'clear-all':['confirm']};
const labels={watch:'订阅编号（见下方列表）',owner:'绑定用户 ID',nickname:'备注',platform:'平台',channel:'频道 ID',bot:'机器人 selfId',id:'群标识（平台:频道）',target:'目标频道 ID',kind:'黑名单类型：game 或 achievement',value:'AppID',steamid:'SteamID / 资料链接',confirm:'输入 confirm 确认'};
function adminFields(){document.getElementById('adminfields').replaceChildren();for(const key of fields[document.getElementById('operation').value]){const label=document.createElement('label'),input=document.createElement('input');label.textContent=labels[key];input.name=key;input.required=!['nickname','owner'].includes(key);if(key==='watch')input.type='number';label.append(input);document.getElementById('adminfields').append(label)}}
document.getElementById('operation').onchange=adminFields;adminFields();document.getElementById('adminform').onsubmit=async event=>{event.preventDefault();const body=Object.fromEntries(new FormData(event.target));body.action=document.getElementById('operation').value;if(body.watch)body.watch=Number(body.watch);if(['clear','clear-all','group-delete'].includes(body.action)&&!confirm('确认删除订阅？历史记录保留。'))return;try{const result=await api('manage',body);document.getElementById('adminresult').textContent=JSON.stringify(result,null,2);await load()}catch(error){document.getElementById('adminresult').textContent=error.message}};

async function loadSettings(){try{const s=await api('settings');const $=id=>document.getElementById(id);$('set-apiKey').value='';$('set-apiKey').placeholder=s.apiKeySet?'已设置（留空保持不变）':'必填';$('set-itadKey').value='';$('set-itadKey').placeholder=s.itadKeySet?'已设置（留空保持不变）':'可选';$('set-interval').value=s.interval;$('set-quitDelay').value=s.quitDelay;$('set-maxGroupSize').value=s.maxGroupSize;$('set-timezone').value=s.timezone;$('set-rankHour').value=s.rankHour;$('set-quietStart').value=s.quietStart;$('set-quietEnd').value=s.quietEnd;$('set-ownedInterval').value=s.ownedInterval;$('set-notifyPresence').checked=s.notifyPresence;$('set-ownedNotify').checked=Boolean(s.ownedNotify);$('set-achievementNotify').checked=Boolean(s.achievementNotify);$('set-image').checked=s.image;$('set-allowCrossGroupInspect').checked=Boolean(s.allowCrossGroupInspect);$('set-debug').checked=Boolean(s.debug);$('set-gameAliases').value=Object.entries(s.gameAliases||{}).map(([k,v])=>k+'='+v).join(String.fromCharCode(10))}catch(e){document.getElementById('settings-status').textContent=e.message}}
function readAliases(){const out={};for(const line of document.getElementById('set-gameAliases').value.split(String.fromCharCode(10))){const t=line.trim();if(!t)continue;const i=t.indexOf('=');const k=i>0?t.slice(0,i).trim():t;const v=i>0?t.slice(i+1).trim():t;if(k)out[k]=v}return out}
document.getElementById('settingsform').onsubmit=async e=>{e.preventDefault();const $=id=>document.getElementById(id);const body={apiKey:$('set-apiKey').value,itadKey:$('set-itadKey').value,interval:Number($('set-interval').value),quitDelay:Number($('set-quitDelay').value),maxGroupSize:Number($('set-maxGroupSize').value),timezone:Number($('set-timezone').value),rankHour:Number($('set-rankHour').value),quietStart:Number($('set-quietStart').value),quietEnd:Number($('set-quietEnd').value),ownedInterval:Number($('set-ownedInterval').value),notifyPresence:$('set-notifyPresence').checked,ownedNotify:$('set-ownedNotify').checked,achievementNotify:$('set-achievementNotify').checked,image:$('set-image').checked,allowCrossGroupInspect:$('set-allowCrossGroupInspect').checked,debug:$('set-debug').checked,gameAliases:readAliases()};try{await api('settings',body);$('settings-status').textContent='已保存';$('set-apiKey').value='';$('set-itadKey').value='';await loadSettings()}catch(e){$('settings-status').textContent=e.message}};
loadSettings();
</script>`
