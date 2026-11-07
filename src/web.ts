import { resolve } from 'node:path'
import type { Context } from 'koishi'
import type {} from '@koishijs/plugin-server' with { "resolution-mode": "import" }
import type {} from '@koishijs/console'
import type { Monitor } from './monitor'
import { manage, adminPage } from './admin'
import { type Runtime, parseSettings, settingsView } from './settings'

const page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Steam 状态监控</title>
<style>
:root{color-scheme:dark;--bg:#0a1220;--surface:#121d30;--surface2:#1a2840;--border:#263550;--border-strong:#35476a;--text:#e9eff8;--muted:#93a7c4;--faint:#5c7090;--accent:#46c2ff;--accent2:#7fd8ff;--green:#3ddc84;--yellow:#f3c84c;--red:#ff6b6b;--radius:14px;--radius-sm:9px;--shadow:0 12px 32px rgba(0,0,0,.35);--font:system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{font:15px/1.6 var(--font);color:var(--text);background:radial-gradient(1200px 600px at 85% -10%,#17253d 0%,var(--bg) 55%),var(--bg);min-height:100vh}
.topbar{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 28px;background:rgba(10,18,32,.82);backdrop-filter:blur(10px);border-bottom:1px solid var(--border)}
.brand{display:flex;align-items:center;gap:14px}
.brand .mark{width:40px;height:40px;border-radius:11px;background:linear-gradient(135deg,var(--accent),#2b6cff);display:grid;place-items:center;box-shadow:0 4px 16px rgba(70,194,255,.35)}
.brand .mark svg{width:22px;height:22px}
.brand h1{font-size:18px;margin:0;letter-spacing:.3px}
.brand p{margin:0;font-size:12.5px;color:var(--muted)}
.actions{display:flex;align-items:center;gap:14px}
#status{font-size:12.5px;color:var(--muted)}
.nav-tabs{display:flex;gap:6px;background:var(--surface2);padding:4px;border-radius:var(--radius-sm);border:1px solid var(--border);margin-bottom:20px}
.tab-btn{background:transparent;border:0;color:var(--muted);font:inherit;font-size:13.5px;font-weight:600;padding:8px 16px;border-radius:6px;cursor:pointer;transition:all .15s}
.tab-btn:hover{color:var(--text);background:rgba(255,255,255,0.04)}
.tab-btn.active{background:var(--accent);color:#06121f;box-shadow:0 2px 10px rgba(70,194,255,.3)}
.tab-pane{display:none}
.tab-pane.active{display:block}
main{max-width:1200px;margin:0 auto;padding:26px 24px 64px}
.shell{max-width:1200px;margin:0 auto;padding:0 24px 64px}
h3{margin:18px 0 6px;font-size:14px;font-weight:650}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin-bottom:22px}
.stat{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:16px 18px;box-shadow:var(--shadow)}
.stat .k{font-size:12px;color:var(--muted);letter-spacing:.4px}
.stat .v{font-size:26px;font-weight:650;margin-top:4px}
.stat .v.accent{color:var(--accent2)}.stat .v.green{color:var(--green)}.stat .v.yellow{color:var(--yellow)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(430px,1fr));gap:18px}
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:20px 22px;margin-bottom:18px;box-shadow:var(--shadow)}
.card h2{margin:0 0 6px;font-size:15px;font-weight:650;letter-spacing:.3px}
.card .hint{margin:0 0 14px;font-size:12.5px;color:var(--muted)}
.scroll{overflow:auto}
table{border-collapse:collapse;width:100%;font-size:13.5px}
thead th{position:sticky;top:0;text-align:left;font-weight:600;color:var(--muted);font-size:12px;letter-spacing:.4px;text-transform:uppercase;padding:8px 12px;border-bottom:1px solid var(--border-strong);background:var(--surface)}
tbody td{padding:11px 12px;border-bottom:1px solid var(--border)}
tbody tr{transition:background .12s}
tbody tr:hover{background:var(--surface2)}
tbody tr:last-child td{border-bottom:0}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;color:var(--muted)}
.badge{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:99px;font-size:12px;font-weight:600}
.badge::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
.badge.game{background:rgba(70,194,255,.14);color:var(--accent2)}
.badge.on{background:rgba(61,220,132,.13);color:var(--green)}
.badge.off{background:rgba(147,167,196,.12);color:var(--muted)}
.btn{font:inherit;font-weight:600;padding:9px 16px;border:0;border-radius:var(--radius-sm);cursor:pointer;transition:filter .15s,transform .05s}
.btn:active{transform:translateY(1px)}
.btn.primary{background:linear-gradient(135deg,var(--accent),#2b6cff);color:#06121f;box-shadow:0 4px 14px rgba(70,194,255,.3)}
.btn.ghost{background:transparent;color:var(--text);border:1px solid var(--border-strong)}
.btn.danger{background:rgba(255,107,107,.12);color:var(--red)}
.btn:hover{filter:brightness(1.08)}
.btn:disabled{opacity:.55;cursor:not-allowed}
.switch{position:relative;display:inline-block;width:42px;height:24px;border-radius:99px;background:var(--border-strong);cursor:pointer;transition:background .18s;flex:none}
.switch::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .18s}
.switch.on{background:var(--green)}
.switch.on::after{transform:translateX(18px)}
.switch.busy{opacity:.5;pointer-events:none}
label{display:block;font-size:12.5px;color:var(--muted);margin-bottom:4px}
input,select{font:inherit;width:100%;padding:9px 12px;color:var(--text);background:var(--surface2);border:1px solid var(--border-strong);border-radius:var(--radius-sm)}
input:focus,select:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px rgba(70,194,255,.18)}
.field{margin-bottom:12px}
.form-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
.form-actions{margin-top:6px}
pre{white-space:pre-wrap;margin:0;padding:14px;background:var(--surface2);border:1px solid var(--border);border-radius:var(--radius-sm);font:13px/1.7 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
#rank{max-height:320px;overflow:auto}
.toolbar{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:12px;flex-wrap:wrap}
.toolbar .hint{margin:0}
#heatmap{display:flex;gap:6px;flex-wrap:wrap}
.heat{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:30px}
.heat .cell{width:30px;height:30px;border-radius:7px;background:rgba(70,194,255,.08);border:1px solid var(--border)}
.heat .day{font-size:10px;color:var(--faint)}
.timeline-item{display:grid;grid-template-columns:1fr;gap:5px;padding:10px 0;border-bottom:1px solid var(--border)}
.timeline-item:last-child{border-bottom:0}
.timeline-item .meta{display:flex;justify-content:space-between;font-size:12.5px;color:var(--muted);flex-wrap:wrap;gap:4px}
.timeline-item .meta b{color:var(--text);font-weight:600}
meter{width:100%;height:8px;border-radius:99px}
meter::-webkit-meter-bar{background:var(--surface2);border:0;border-radius:99px}
meter::-webkit-meter-optimum-value{background:linear-gradient(90deg,var(--accent),#2b6cff);border-radius:99px}
.link{color:var(--accent2);text-decoration:none}
.link:hover{text-decoration:underline}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:4px}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
@media (max-width:640px){.topbar{padding:12px 16px}.brand p{display:none}main{padding:18px 12px 48px}.grid{grid-template-columns:1fr}}
</style>
<header class="topbar"><div class="brand"><div class="mark"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#06121f" stroke-width="2"/><circle cx="9" cy="10" r="1.6" fill="#06121f"/><circle cx="15" cy="10" r="1.6" fill="#06121f"/><path d="M8 15.5l2 2 6-6" stroke="#06121f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></div><div><h1>Steam 状态监控</h1><p>实时状态 · 群订阅 · 游玩记录</p></div></div><div class="actions"><span id="status" role="status">正在加载</span><button id="refresh" class="btn primary">刷新</button></div></header>
<main>
<nav class="nav-tabs" role="tablist">
  <button class="tab-btn active" role="tab" aria-selected="true" data-tab="overview">概览与分析</button>
  <button class="tab-btn" role="tab" aria-selected="false" data-tab="users">用户数据</button>
  <button class="tab-btn" role="tab" aria-selected="false" data-tab="groups">群组订阅与配置</button>
  <button class="tab-btn" role="tab" aria-selected="false" data-tab="admin">管理与设置</button>
</nav>

<div id="tab-overview" class="tab-pane active" role="tabpanel">
  <section class="stats"><div class="stat"><div class="k">监控用户</div><div class="v accent" id="stat-players">—</div></div><div class="stat"><div class="k">在线</div><div class="v green" id="stat-online">—</div></div><div class="stat"><div class="k">订阅群</div><div class="v yellow" id="stat-groups">—</div></div><div class="stat"><div class="k">游玩记录</div><div class="v" id="stat-records">—</div></div></section>
  <section class="card"><div class="toolbar"><div><h2>排行榜</h2><p class="hint">按已结算游玩时长排名</p></div><label style="width:120px">统计天数<select id="days"><option>1</option><option>7</option><option>30</option><option>90</option></select></label></div><pre id="rank">连接后显示</pre></section>
  <section class="card"><h2>每日活动热力图与时间线</h2><p class="hint">最近 30 天已结算时长；悬停查看分钟数</p><div id="heatmap"></div><h2 style="margin-top:22px">游玩时间线</h2><div id="timeline"></div></section>
</div>

<div id="tab-users" class="tab-pane" role="tabpanel">
  <section class="card"><h2>监控用户实时状态</h2><p class="hint">可视化查看所有已添加用户的 Steam 资料、当前状态与最后在线</p><div class="scroll"><table><thead><tr><th>玩家</th><th>SteamID</th><th>状态</th><th>游戏名称</th><th>最近采集</th></tr></thead><tbody id="players"></tbody></table></div></section>
  <section class="card"><h2>最近游玩记录</h2><p class="hint">最近 200 条已结算会话</p><div class="scroll"><table><thead><tr><th>SteamID</th><th>游戏</th><th>开始</th><th>时长</th></tr></thead><tbody id="records"></tbody></table></div></section>
</div>

<div id="tab-groups" class="tab-pane" role="tabpanel">
  <section class="card"><h2>群组订阅与独立配置</h2><p class="hint">管理各个群组的推送开关以及独立的人数上限、静默时间与图片渲染偏好</p><div class="scroll"><table><thead><tr><th>频道 / 群信息</th><th>全局总开关</th><th>成就推送</th><th>游戏入库</th><th>日报推送</th><th>独立配置管理</th></tr></thead><tbody id="groups"></tbody></table></div></section>
  <div id="group-modal" style="display:none;background:var(--surface);border:1px solid var(--accent);border-radius:var(--radius);padding:20px;margin-bottom:18px;box-shadow:var(--shadow)">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
      <h3 id="modal-group-title" style="margin:0;font-size:16px;color:#fff">群组独立配置</h3>
      <button class="btn ghost" onclick="$('group-modal').style.display='none'">关闭</button>
    </div>
    <div id="modal-group-watches" style="margin-bottom:16px">
      <p class="hint" style="margin-bottom:8px">当前群绑定的 Steam 用户列表</p>
      <div class="scroll" style="max-height:180px">
        <table><thead><tr><th>Steam 用户</th><th>SteamID</th><th>群内绑定人</th><th>备注</th></tr></thead><tbody id="modal-watches-body"></tbody></table>
      </div>
    </div>
    <form id="group-cfg-form">
      <input type="hidden" id="cfg-group-id">
      <div class="form-row">
        <div class="field"><label>该群最大监控人数（留空继承全局）</label><input id="cfg-maxSize" type="number" min="1" max="100"></div>
        <div class="field"><label>该群静默开始小时（留空继承全局）</label><input id="cfg-quietStart" type="number" min="0" max="23"></div>
        <div class="field"><label>该群静默结束小时（留空继承全局）</label><input id="cfg-quietEnd" type="number" min="0" max="23"></div>
        <div class="field"><label>该群上下线通知偏好</label><select id="cfg-notifyPresence"><option value="">继承全局</option><option value="true">开启</option><option value="false">关闭</option></select></div>
        <div class="field"><label>该群图片卡片渲染偏好</label><select id="cfg-image"><option value="">继承全局</option><option value="true">强制图片</option><option value="false">强制文本</option></select></div>
      </div>
      <div class="form-actions"><button class="btn primary">保存群独立配置</button><span id="cfg-status" class="hint" style="margin-left:10px"></span></div>
    </form>
  </div>
  <section class="card"><h2>添加监控订阅</h2><p class="hint">解析 SteamID64 / 好友码 / 资料链接 / vanity ID</p><form id="watchform"><div class="form-row"><div class="field"><label>平台</label><input id="platform" required placeholder="onebot"></div><div class="field"><label>频道 ID</label><input id="channel" required></div><div class="field"><label>机器人 selfId</label><input id="bot" required></div><div class="field"><label>SteamID / 资料链接</label><input id="steamid" required></div></div><div class="form-actions"><button class="btn primary">添加监控</button></div></form><div class="scroll" style="margin-top:16px"><table><thead><tr><th>频道</th><th>SteamID</th><th>操作</th></tr></thead><tbody id="watches"></tbody></table></div></section>
</div>

<div id="tab-admin" class="tab-pane" role="tabpanel">
</div>

</main>
<script>
const $=id=>document.getElementById(id)
document.querySelectorAll('.tab-btn').forEach(btn=>{btn.onclick=()=>{document.querySelectorAll('.tab-btn').forEach(b=>{b.classList.remove('active');b.setAttribute('aria-selected','false')});document.querySelectorAll('.tab-pane').forEach(p=>p.classList.remove('active'));btn.classList.add('active');btn.setAttribute('aria-selected','true');const tab=$(('tab-'+btn.dataset.tab));if(tab)tab.classList.add('active')}})

async function api(path,body){const r=await fetch('/steam-status-monitor/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||('请求失败 ('+r.status+')'));return data}
function badge(kind,text){const s=document.createElement('span');s.className='badge '+kind;s.textContent=text;return s}
function cell(value){const td=document.createElement('td');if(value instanceof Node)td.append(value);else td.textContent=String(value);return td}
function row(id,values){const tr=document.createElement('tr');for(const value of values)tr.append(cell(value));$(id).append(tr);return tr}
function mono(value){const s=document.createElement('span');s.className='mono';s.textContent=value;return s}
function stateBadge(p){if(p.gameName)return badge('game',p.gameName);return p.state>0?badge('on','在线'):badge('off','离线')}
function toggle(id,field,on){const sw=document.createElement('span');sw.className='switch'+(on?' on':'');sw.setAttribute('role','switch');sw.setAttribute('aria-checked',String(on));sw.setAttribute('aria-label',id+' '+field);sw.onclick=async()=>{sw.classList.add('busy');try{await api('group',{id,field,value:!on});await refresh()}catch(e){$('status').textContent=e.message;sw.classList.remove('busy')}};return sw}

async function refresh(){try{const data=await api('snapshot');for(const id of ['players','groups','records'])$(id).replaceChildren();const online=data.players.filter(p=>p.state>0).length;$('stat-players').textContent=data.players.length;$('stat-online').textContent=online;$('stat-groups').textContent=data.groups.length;$('stat-records').textContent=data.records.length;
for(const p of data.players){
  const avatarImg = p.avatar ? '<img src="'+p.avatar+'" style="width:24px;height:24px;border-radius:4px;vertical-align:middle;margin-right:8px">' : '';
  const playerSpan = document.createElement('span');
  playerSpan.innerHTML = avatarImg + (p.name || '—');
  row('players',[playerSpan,mono(p.steamid),stateBadge(p),p.gameName||'无',new Date(p.seen).toLocaleString()]);
}
if(!data.players.length)row('players',['暂无监控用户','—','—','—','—']);
for(const g of data.groups){
  const tr=document.createElement('tr');
  const groupCell = document.createElement('td');
  const avatarUrl = g.platform === 'onebot' ? 'https://p.qlogo.cn/gh/'+g.channel+'/'+g.channel+'/100/' : '';
  const avatarHtml = avatarUrl ? '<img src="'+avatarUrl+'" style="width:34px;height:34px;border-radius:8px;object-fit:cover;flex-shrink:0" onerror="this.remove()">' : '';
  const nameHtml = g.name ? '<div style="font-weight:600;color:#fff;font-size:13.5px">'+g.name+'</div>' : '<div style="font-weight:600;color:#fff;font-size:13.5px">群聊 '+g.channel+'</div>';
  const subHtml = '<div class="mono" style="font-size:11.5px;color:var(--muted)">'+g.platform+':'+g.channel+'</div>';
  groupCell.innerHTML = '<div style="display:flex;align-items:center;gap:10px">'+avatarHtml+'<div>'+nameHtml+subHtml+'</div></div>';
  tr.append(groupCell);
  for(const field of ['enabled','achievements','owned','rank']){const td=cell(toggle(g.id,field,g[field]));tr.append(td)}
  const cfgTd=document.createElement('td');
  const btn=document.createElement('button');
  btn.className='btn ghost';
  btn.textContent='独立配置与成员';
  btn.onclick=()=>{
    $('cfg-group-id').value = g.id;
    $('modal-group-title').textContent = (g.name || ('群聊 ' + g.channel)) + ' (' + g.platform + ':' + g.channel + ') 独立配置';
    $('cfg-maxSize').value = g.maxSize || '';
    $('cfg-quietStart').value = g.quietStart !== undefined ? g.quietStart : '';
    $('cfg-quietEnd').value = g.quietEnd !== undefined ? g.quietEnd : '';
    $('cfg-notifyPresence').value = g.notifyPresence !== undefined ? String(g.notifyPresence) : '';
    $('cfg-image').value = g.image !== undefined ? String(g.image) : '';
    $('modal-watches-body').replaceChildren();
    const groupWatches = (data.watches || []).filter(w => (w.platform + ':' + w.channel) === g.id);
    for(const w of groupWatches){
      const pl = data.players.find(p => p.steamid === w.steamid);
      const name = w.nickname ? w.nickname + ' (' + (pl?.name || '未知') + ')' : (pl?.name || '—');
      const trW = document.createElement('tr');
      const plTd = document.createElement('td');
      const av = pl?.avatar ? '<img src="'+pl.avatar+'" style="width:20px;height:20px;border-radius:4px;vertical-align:middle;margin-right:6px">' : '';
      plTd.innerHTML = av + name;
      trW.append(plTd, cell(mono(w.steamid)), cell(w.owner || '无'), cell(w.nickname || '无'));
      $('modal-watches-body').append(trW);
    }
    if(!groupWatches.length) row('modal-watches-body', ['本群暂无绑定用户', '—', '—', '—']);
    $('group-modal').style.display = 'block';
    $('group-modal').scrollIntoView({ behavior: 'smooth' });
  };
  cfgTd.append(btn);
  tr.append(cfgTd);
  $('groups').append(tr);
}
if(!data.groups.length)row('groups',['暂无订阅群','—','—','—','—','—']);
for(const r of data.records){const mins=Math.round((r.end-r.start)/60000);row('records',[mono(r.steamid),r.name,new Date(r.start).toLocaleString(),mins<60?mins+' 分钟':(mins/60).toFixed(1)+' 小时'])}if(!data.records.length)row('records',['暂无记录','—','—','—']);
$('rank').textContent=(await api('rank?days='+$('days').value)).text;$('status').textContent='已更新 '+new Date().toLocaleTimeString()}catch(e){$('status').textContent=e.message}}

$('group-cfg-form').onsubmit = async e => {
  e.preventDefault();
  const id = $('cfg-group-id').value;
  const maxSize = $('cfg-maxSize').value ? Number($('cfg-maxSize').value) : undefined;
  const quietStart = $('cfg-quietStart').value !== '' ? Number($('cfg-quietStart').value) : undefined;
  const quietEnd = $('cfg-quietEnd').value !== '' ? Number($('cfg-quietEnd').value) : undefined;
  const notifyPresence = $('cfg-notifyPresence').value !== '' ? $('cfg-notifyPresence').value === 'true' : undefined;
  const image = $('cfg-image').value !== '' ? $('cfg-image').value === 'true' : undefined;
  try {
    await api('manage', { action: 'group-config', id, maxSize, quietStart, quietEnd, notifyPresence, image });
    $('cfg-status').textContent = '已保存群配置';
    await refresh();
  } catch(err) {
    $('cfg-status').textContent = err.message;
  }
};

async function activity(){const data=await api('activity');$('heatmap').replaceChildren();for(const day of data.days){const wrap=document.createElement('div');wrap.className='heat';const cell=document.createElement('div');cell.className='cell';const ratio=Math.min(day.minutes/480,1);cell.style.background='rgba(70,194,255,'+(0.06+ratio*0.72)+')';cell.title=day.date+': '+Math.round(day.minutes)+' 分钟';const label=document.createElement('span');label.className='day';label.textContent=day.date.slice(5);wrap.append(cell,label);$('heatmap').append(wrap)}$('timeline').replaceChildren();for(const r of data.records.slice(0,30)){const item=document.createElement('div');item.className='timeline-item';const meta=document.createElement('div');meta.className='meta';const name=document.createElement('b');name.textContent=r.name;const span=document.createElement('span');span.textContent=new Date(r.start).toLocaleString()+' → '+new Date(r.end).toLocaleTimeString();meta.append(name,span);const bar=document.createElement('meter');bar.min=0;bar.max=1440;bar.value=Math.max(0,(r.end-r.start)/60000);bar.setAttribute('aria-label',r.name+' '+Math.round((r.end-r.start)/60000)+' 分钟');item.append(meta,bar);$('timeline').append(item)}if(!data.records.length)$('timeline').innerHTML='<p class="hint">暂无时间线数据</p>';$('watches').replaceChildren();for(const watch of data.watches){const tr=document.createElement('tr');tr.append(cell(watch.platform+':'+watch.channel),cell(mono(watch.steamid)));const td=cell('');const button=document.createElement('button');button.className='btn danger';button.textContent='删除';button.onclick=async()=>{if(!confirm('删除此监控订阅？'))return;try{await api('watch-delete',{id:watch.id});await activity()}catch(e){$('status').textContent=e.message}};td.append(button);tr.append(td);$('watches').append(tr)}if(!data.watches.length)row('watches',['暂无订阅','—','—'])}

async function load(){await refresh();try{await activity()}catch(e){$('status').textContent=e.message}}$('refresh').onclick=load;$('days').onchange=refresh;load();
$('watchform').onsubmit=async e=>{e.preventDefault();try{await api('watch-add',{platform:$('platform').value,channel:$('channel').value,bot:$('bot').value,steamid:$('steamid').value});await refresh();await activity()}catch(e){$('status').textContent=e.message}};
</script></html>`

export function web(ctx: Context, monitor: Monitor, runtime: Runtime) {
  ctx.inject(['server'], (ctx) => {
    ctx.inject(['console'], ctx => {
      ctx.console.addEntry(resolve(__dirname, '../client/index.js'))
    })
    ctx.server.get('/steam-status-monitor', koa => {
      koa.set('Cache-Control', 'no-store')
      koa.set('X-Frame-Options', 'SAMEORIGIN')
      koa.set('Content-Security-Policy', "frame-ancestors 'self'")
      koa.type = 'html'
      // Inject adminPage into the new admin tab
      const finalPage = page.replace('<div id="tab-admin" class="tab-pane" role="tabpanel">\n</div>', `<div id="tab-admin" class="tab-pane" role="tabpanel">\n${adminPage}\n</div>`)
      koa.body = finalPage
    })
    ctx.server.all('/steam-status-monitor/api/:action', async koa => {
      koa.set('Cache-Control', 'no-store')
      if (koa.method === 'POST' && koa.params.action === 'manage') {
        try { koa.body = await manage(ctx, monitor, koa.request.body) }
        catch { koa.status = 400; koa.body = { error: '管理操作失败，请检查输入、人数上限或 Steam 连接' } }
      } else if (koa.method === 'GET' && koa.params.action === 'settings') {
        koa.body = settingsView(runtime.config)
      } else if (koa.method === 'POST' && koa.params.action === 'settings') {
        try {
          const next = parseSettings(koa.request.body, runtime.config)
          await runtime.update(next)
          koa.body = settingsView(next)
        } catch { koa.status = 400; koa.body = { error: '设置无效，请检查取值范围和简称格式' } }
      } else if (koa.method === 'GET' && koa.params.action === 'snapshot') {
        koa.body = {
          players: await ctx.database.get('steam_state', {}),
          groups: await ctx.database.get('steam_group', {}),
          watches: await ctx.database.get('steam_watch', {}),
          records: await ctx.database.get('steam_record', {}, { sort: { end: 'desc' }, limit: 200 })
        }
      } else if (koa.method === 'GET' && koa.params.action === 'rank') {
        const days = Number(koa.query.days ?? 1)
        if (!Number.isInteger(days) || days < 1 || days > 90) { koa.status = 400; return }
        koa.body = { text: await monitor.rank(undefined, days) }
      } else if (koa.method === 'GET' && koa.params.action === 'activity') {
        const now = Date.now()
        const records = await ctx.database.get('steam_record', { end: { $gt: now - 30 * 86400000 } }, { sort: { end: 'desc' } })
        const days = Array.from({ length: 30 }, (_, index) => {
          const end = Math.floor((now + monitor.config.timezone * 3600000) / 86400000) * 86400000 - monitor.config.timezone * 3600000 - (28 - index) * 86400000
          return { date: new Date(end - 86400000 + monitor.config.timezone * 3600000).toISOString().slice(0, 10), minutes: records.reduce((sum, row) => sum + Math.max(0, Math.min(row.end, end) - Math.max(row.start, end - 86400000)) / 60000, 0) }
        })
        koa.body = { days, records, watches: await ctx.database.get('steam_watch', {}) }
      } else if (koa.method === 'POST' && koa.params.action === 'watch-delete') {
        const body: unknown = koa.request.body
        if (!body || typeof body !== 'object' || !('id' in body) || typeof body.id !== 'number' || !Number.isInteger(body.id)) { koa.status = 400; return }
        await ctx.database.remove('steam_watch', { id: body.id })
        koa.body = { ok: true }
      } else if (koa.method === 'POST' && koa.params.action === 'watch-add') {
        const body: unknown = koa.request.body
        if (!body || typeof body !== 'object' || !('platform' in body) || typeof body.platform !== 'string' || !('channel' in body) || typeof body.channel !== 'string' || !('bot' in body) || typeof body.bot !== 'string' || !('steamid' in body) || typeof body.steamid !== 'string' || !body.platform || !body.channel || !body.bot) { koa.status = 400; return }
        try {
          const steamid = await monitor.api.resolve(body.steamid)
          const watches = await ctx.database.get('steam_watch', { platform: body.platform, channel: body.channel })
          const group = (await ctx.database.get('steam_group', { id: `${body.platform}:${body.channel}` }))[0]
          const limit = group?.maxSize ?? monitor.config.maxGroupSize
          if (!watches.some(watch => watch.steamid === steamid) && watches.length >= limit) { koa.status = 409; return }
          if (!(await monitor.api.players([steamid])).length) { koa.status = 400; return }
          const id = `${body.platform}:${body.channel}`
          if (!group) await ctx.database.create('steam_group', { id, platform: body.platform, channel: body.channel, bot: body.bot, enabled: true, achievements: true, owned: true, rank: false, lastRank: '' })
          await ctx.database.upsert('steam_watch', [{ platform: body.platform, channel: body.channel, bot: body.bot, steamid, owner: '', nickname: '' }], ['platform', 'channel', 'steamid'])
          koa.body = { ok: true }
        } catch { koa.status = 502; koa.body = { error: 'Steam 查询失败' } }
      } else if (koa.method === 'POST' && koa.params.action === 'group') {
        const body: unknown = koa.request.body
        if (!body || typeof body !== 'object' || !('id' in body) || typeof body.id !== 'string' || !('field' in body) || !('value' in body)) { koa.status = 400; return }
        const field = body.field
        if (field !== 'enabled' && field !== 'achievements' && field !== 'owned' && field !== 'rank') { koa.status = 400; return }
        if (typeof body.value !== 'boolean') { koa.status = 400; return }
        await ctx.database.set('steam_group', { id: body.id }, { [field]: body.value })
        koa.body = { ok: true }
      } else koa.status = 404
    })
  })
}
