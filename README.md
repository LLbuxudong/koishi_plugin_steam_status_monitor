# koishi-plugin-steam-status-monitor

将 [Maoer233/astrbot_plugin_steam_status_monitor](https://github.com/Maoer233/astrbot_plugin_steam_status_monitor) 的 Steam 监控功能移植到 Koishi 4。参考版本 v4.13.1，提交 `ffa61b3cd3712337977ff058299eb6fd817313e2`。保留上游 MIT 许可证。本项目不是上游作者发布的官方 Koishi 版本。

## 安装

需要 Node.js 20+、Koishi 4.18+、数据库和 http 服务。WebUI 需要 server 服务，图片需要 puppeteer 服务。

在本目录执行：

```sh
npm ci
npm test
npm pack
```

本工作区安装到现有 Koishi 应用：在 `koishi-app` 目录执行：

```sh
npm install ../plugin/koishi_plugin_steam_status_monitor/koishi-plugin-steam-status-monitor-1.0.0.tgz
```

然后在 Koishi 控制台添加 `steam-status-monitor` 插件，填写 `apiKey` 并启用。不要把密钥写入源码或提交到 Git。已有应用使用 Yarn 元数据；本次按要求使用 npm，不要交替执行两个包管理器安装依赖。

## 配置

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| apiKey | 必填 | Steam Web API Key，密文输入框 |
| itadKey | 空 | 可选 ITAD Key，用于美国区历史低价 |
| interval | 60 | 秒；所有好友统一轮询间隔，最小 10 秒，0 视为默认 60 秒 |
| quitDelay | 180 | 确认退出游戏等待秒数 |
| maxGroupSize | 20 | 每频道监控人数上限 |
| timezone | 8 | UTC 偏移，排行榜统计日从 04:00 开始 |
| rankHour | 8 | 日报发送小时；启用本群日报后生效 |
| quietStart / quietEnd | 0 / 0 | 静默小时；相等表示不静默，静默消息不补发 |
| notifyPresence | false | 是否通知上线、离线 |
| ownedNotify | true | 新游戏入库通知全局总开关（群内另有独立开关） |
| achievementNotify | true | 成就解锁通知全局总开关（群内另有独立开关） |
| ownedInterval | 1800 | 游戏库采集间隔秒数，至少 300 |
| image | false | 用 puppeteer 渲染通知和价格卡片；无服务时返回文字 |

游戏缩略图与玩家头像会本地缓存（默认最多 100 张、保留一周），减少重复请求 Steam CDN；缓存失效或下载失败时回退为远程直连。

Steam 的个人资料与游戏详情需要公开，否则游戏库、成就可能不可查询。统计仅从启用监控后开始，不是 Steam 的历史游玩时长。

## 命令

按你的 Koishi 配置添加命令前缀，例如 `/steam list`。`steam addid` 要求 **Koishi authority >= 1**，其他管理命令要求 **authority >= 3**，并不自动等同于 QQ 群管理员。

`help steam` 只显示常用命令，管理命令默认隐藏，运行 `help steam -H` 显示你有权使用的全部命令（需要安装 `@koishijs/plugin-help`）。

**常用命令**

| 命令 | 用途 |
| --- | --- |
| steam addid ID[,ID] [备注或@用户] | 权限 ≥ 1：添加本群监控，默认绑定操作人 |
| steam list | 本群监控状态 |
| steam rank [天数] / allrank [天数] | 本群 / 全局排行榜，1～90 天；allrank 需权限 ≥ 3 |
| steam mygames [ID或@用户] | 游戏库前 50 款，按总时长排序 |
| steam openbox [ID或@用户] | 公开资料；别名 steamwho、在干嘛 |
| steam achievements [AppID] | 查看本账号指定游戏成就；省略 AppID 时查看当前游戏 |
| steam price 游戏名/简称/AppID/链接 | 价格与详情；多结果时 3 分钟内回复序号 |
| steam price -px 游戏名 | 直接查询第一项（原 steam px） |
| steam price -game 游戏名 | 游戏详情和多地区价格（原 steam game） |

**管理命令（help steam -H 可见）**

| 命令 | 用途 |
| --- | --- |
| steam delid ID | 删除本群监控 |
| steam on / off | 开关本群监控 |
| steam rank_on / rank_off | 日报开关 |
| steam achievement_on / achievement_off | 成就通知开关 |
| steam owned_on / owned_off | 入库通知开关 |
| steam syncgames | 安排本群游戏库刷新 |
| steam BL list/add/del [AppID] | 游戏通知黑名单 |
| steam achievement_blacklist list/add/del [AppID] | 成就黑名单 |
| steam push_group 频道ID | 复制当前群订阅到同平台频道 |
| steam delpush_group 频道ID | 停止该频道推送 |
| steam config / set | 查看非敏感设置 / 配置入口说明 |
| steam rs | 重新采集，不清除统计 |
| steam clear_groupids confirm | 清空本群监控，保留历史 |
| steam clear_allids confirm | 清空全部监控，保留历史 |

支持 SteamID64、数字好友码、Steam 资料链接和 vanity ID。一个人绑定多个账户时，省略 ID 的查询使用第一条绑定，建议明确输入 ID。

游戏查询 `steam price`（含 `-px`、`-game`）支持完整名称、关键词、常用简称、AppID 和商店链接，例如 `steam price -game 老头环`、`steam price CS2`、`steam price -px Portal 2`。`-px` 直接取首项；其他情况出现多个结果时，按名称重合度（完全一致 > 包含 > 字符合集/双字重合）排序取最相近的前三个候选，在 3 分钟内回复序号。中文短词会额外用 Steam 商店搜索页兜底以补全中文结果；但 Steam 商店数据本身以英文名为准（如 `ATRI -My Dear Moments-` 无中文标题），无法保证把中文译名、错别字昵称映射到对应游戏，必要时可把该译名加入 `gameAliases`。简称通过配置项 `gameAliases` 映射到 AppID 或完整名称，忽略大小写及空格；可添加自己常用的简称。账号查询（如 mygames）仍接收 Steam 用户标识，不接收游戏名称。

## WebUI

启用 `console`、`server` 服务后，Koishi 控制台侧边栏会出现 **Steam 状态监控**（控制台页面权限 3），点击直接打开并加载数据，无需独立令牌。此接入参考 koishi-shangxue-apps 的 `console.addEntry` 扩展方式；无需额外前端构建。反向代理需要同时转发 `/steam-status-monitor` 路径。

页面包含：实时状态与群订阅开关、排行榜、最近游玩记录、30 天热力图和时间线、监控订阅管理、**插件设置**，以及参考上游 AstrBot WebUI 分类补出的**管理中心**：订阅绑定/备注、新增群、复制群订阅到推送频道、黑名单增删、测试 Steam 账号、刷新游戏库、重新采集、清空或删除群（保留历史）。

**插件设置**表单可在网页上修改全部运行参数并即时生效、持久化：Steam / ITAD API Key（密钥留空保持不变，不回显明文）、轮询间隔、退出确认等待、每群人数上限、时区、日报小时、静默起止小时、游戏库检测间隔、上线/离线通知、入库通知、成就通知、图片卡片开关，以及游戏简称（每行「简称=AppID/完整名」）。这些改动存入插件自有表并覆盖插件配置页的初始值，重启后保留。命令权限仍通过 Koishi 指令管理配置，页面提供直达链接；QQ 官方模板和 LLM 设置由对应适配器/插件管理。

也可直接访问 `http://你的Koishi地址:5140/steam-status-monitor`。页面及管理 API 不做身份校验，能访问端口的人即可查看数据、管理订阅及群开关，控制台页面权限不保护这些直接路由。仅限可信网络使用；公网部署必须在反向代理增加身份验证，并限制直接访问 Koishi 端口。

## 与 AstrBot 的差异及当前限制

- 使用 Koishi 数据库、命令权限、生命周期和 bot 路由代替 AstrBot 接口；不会自动迁移 AstrBot JSON/数据库。
- QQ 官方模板按钮、AstrBot LLM tool 和模型翻译接口没有跨框架等价实现，改为普通 Koishi 命令和 Steam 原始搜索。没有接入第三方 LLM 插件。
- WebUI 为嵌入 Koishi 控制台的独立管理页；图表为每日热力单元和时长时间线，非原版像素复刻。
- 图片使用通用文字卡片，不是原版带头像、游戏封面和成就图标的模板；价格覆盖 CN/HK/TW/JP/US，ITAD 仅历史低价，不含完整跨商店优惠列表。
- 首次状态、游戏库和成就采集静默建立基线；退出防抖，成就每 20 分钟及结束后约 5 分钟检测。最终成就任务持久化。
- 自动游戏库采集每天最多 3000 次请求（04:00 换日，失败请求也计入），预算持久化；移出后 7 天内重新出现的游戏不重复播报。用户较多时应增大 ownedInterval；手动游戏库查询不计入自动采集预算。
- 通知先写入持久队列，发送失败从 1 分钟起指数退避、最长每小时重试；关闭目标群后取消积压推送。适配器发送成功后数据库删除前进程崩溃可能重复发送，不保证恰好一次。静默时段新产生的通知直接跳过，旧的失败通知仍可重试。轮询采样存在时间误差，离线期间不可恢复真实开始/结束时间。排行榜只包含已结算记录。

## 验收步骤

1. 在测试群为自己设置 Koishi 权限 3。运行 `steam addid 你的SteamID`，然后 `steam list`；首次采集不应推送历史状态。
2. 开始游戏，等待下一轮轮询（默认 60 秒）应收到开始通知。退出后等待至少 3 分钟加轮询时间，应收到结束时长；短暂断线后恢复不应重复结算。
3. 运行 `steam rank`、`steam rank 0`：前者显示记录，后者拒绝非法天数。
4. 运行 `steam mygames`，再新获得一款游戏，等待 ownedInterval；首次只建立基线，之后新增才通知。隐私资料应返回失败提示，不应当作空库。
5. 进入支持成就的游戏，等首次成就基线后解锁成就；检测周期内或退出后的同步应通知。
6. 运行 `steam price Portal` 后回复候选数字，再测试 `steam price -p Portal`、`steam price -g Portal` 与 `steam price -g 620`；简称如 `steam price -g csgo` 应解析到同一游戏。ITAD 需单独提供密钥。
7. 直接打开 WebUI，确认自动加载；测试群功能开关、添加和删除测试订阅，并在管理中心测试黑名单增删、绑定备注、复制推送、刷新与清空等操作。
8. 启用 puppeteer 和 image 后重复游戏通知与价格查询，检查适配器是否正常发送图片。
9. 重启插件后确认订阅与历史记录保留；运行 `steam off` 后不应再推送本群。

已执行 `npm test` 的独立 Koishi 内存数据库驱动，覆盖命令入口、帮助可见性（默认列表与 `-a` 隐藏列表）、非法天数、空列表、首次静默、假退出、游戏切换、延迟结束、轮询和日界，以及价格名称/简称/AppID/链接与 `-p`、`-g` 选项。`node scripts/web-check.cjs` 验证真实本地 HTTP 免令牌访问、参数拒绝、活动数据与管理接口（黑名单、新增群、同步等）；`--serve` 提供独立浏览器验收实例，不连接正式 bot。管理中心的黑名单添加与查询已在真实浏览器中操作通过。

尚未使用真实 Steam 账号验证网络响应、实际成就/入库变化，也未向现有 OneBot 群发送消息。请按上述步骤测试并提供不含密钥的日志。

## 发布

包内已提供 Koishi 插件命名、入口、类型声明、描述、关键词、服务依赖及 MIT 许可证。发布前将仓库地址和维护者信息补为你实际拥有的地址与身份，确认 npm 名称可用，并完成真实 bot 验收：

```sh
npm test
npm pack --dry-run
npm login
npm publish --access public
```

不要将上游仓库填写为本移植包的维护仓库。Git 已初始化，未自动创建提交、远程或推送。未自动发布 npm。
