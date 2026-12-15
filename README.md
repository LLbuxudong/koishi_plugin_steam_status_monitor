# koishi-plugin-steam-status-monitor

参考 [AstrBot Steam Status Monitor](https://github.com/Maoer233/astrbot_plugin_steam_status_monitor)，基于本地已安装的 Koishi 版 1.0.0 继续移植，不包含 AI。Node.js 20+、Koishi 4.18、数据库和 HTTP 服务必需。生产环境使用持久数据库。在插件配置页填写 `apiKey`，不要在群里发送密钥。

## 迁移

1. 先备份数据库。让 `steam-friend-status-fork` 在同一 Koishi 数据库注册 `SteamUser` 表，避免两个插件同时用同一密钥轮询。
2. 由权限等级至少 3 的用户在每个原群执行 `steam migrate`。旧表的 `effectGroups` 只包含频道号，不含平台；多平台频道号相同时请先人工核对。
3. 检查返回的新增、冲突、无效、超限数量及 `steam list`。已存在相同用户或 SteamID 的绑定不会覆盖。超限可调大 `maxGroupSize` 后重试。确认后停用旧插件。迁移不删除旧数据，也不复制历史记录。

## 使用

- `steam addid 好友码 [备注]`、`steam list`、`steam openbox`：绑定和查询。首次采样建立基线。
- `steam mygames`、`steam achievements 730`、`steam price 730`、`steam rank 7`：游戏库、成就、商店价格、已结算时长排行。
- 群管理：`steam on` / `steam off`，`steam owned_on`、`steam achievement_on`、`steam rank_on`（对应关闭命令后缀为 `_off`），`steam syncgames` 使本群相关账号的库缓存失效。

同一进程中本插件按密钥排队，Steam Web API 相邻请求至少间隔 60 秒，失败也消耗额度。不要让其他进程或插件共用该密钥。每批最多 100 个账号；手动查询、成就、游戏库会延长实际采样间隔。商店、图片 CDN 和可选的 ITAD 不使用此密钥。

`steam_library` 默认缓存 30 分钟，来源是 GetOwnedGames 可见游戏，不代表私有家庭共享库。头像与封面位于 Koishi 工作目录的 `cache/steam-images`，最多 100 张，有效期 7 天。

## 图片卡片

默认纯文本。启用 Puppeteer 服务并打开插件的 `image` 开关，即可使用通知、监控列表、个人资料、排行榜、游戏库、成就和价格卡片。截图失败时自动回退到文字。监控列表、排行榜和已解锁成就最多显示 20 条，游戏库按时长显示前 30 款，超出部分标注数量。模板入口为 `lib/render.js` 的 `exports.buildHtml`。

## 本地验证

在源码目录执行 `npm ci`、`npm test`，使用模拟群、内存数据库和模拟 HTTP，不连接真实 Steam。`npm pack` 可生成本地安装包。
