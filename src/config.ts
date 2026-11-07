import { Schema } from 'koishi'

export interface Config {
  apiKey: string
  itadKey: string
  interval: number
  quitDelay: number
  maxGroupSize: number
  timezone: number
  rankHour: number
  quietStart: number
  quietEnd: number
  notifyPresence: boolean
  ownedNotify: boolean
  achievementNotify: boolean
  ownedInterval: number
  image: boolean
  allowCrossGroupInspect: boolean
  debug: boolean
  gameAliases: Record<string, string>
}
export const Config: Schema<Config> = Schema.object({
  apiKey: Schema.string().role('secret').required().description('Steam Web API Key'),
  itadKey: Schema.string().role('secret').default('').description('可选 IsThereAnyDeal API Key'),
  interval: Schema.number().min(0).default(60).description('查询间隔，单位：秒（所有好友统一按此频率轮询，最小 10 秒；0 视为默认 60 秒）'),
  quitDelay: Schema.number().min(0).default(180).description('结束游戏确认等待秒数'),
  maxGroupSize: Schema.number().min(1).max(100).default(20),
  timezone: Schema.number().min(-12).max(14).default(8).description('统计时区 UTC 偏移，统计日从当地 04:00 起'),
  rankHour: Schema.number().min(0).max(23).step(1).default(8),
  quietStart: Schema.number().min(0).max(23).step(1).default(0),
  quietEnd: Schema.number().min(0).max(23).step(1).default(0).description('静默结束小时，与开始相同表示不启用'),
  notifyPresence: Schema.boolean().default(false),
  ownedNotify: Schema.boolean().default(true).description('新游戏入库通知开关（全局总开关，群内另有独立开关）'),
  achievementNotify: Schema.boolean().default(true).description('成就解锁通知开关（全局总开关，群内另有独立开关）'),
  ownedInterval: Schema.number().min(300).default(1800).description('游戏库检测间隔秒数'),
  image: Schema.boolean().default(false).description('使用 puppeteer 服务发送图片卡片，未启用时发送文本'),
  allowCrossGroupInspect: Schema.boolean().default(false).description('是否允许普通用户跨群查看全局所有绑定用户数据（关闭时仅权限4以上或管理中心可跨群）'),
  debug: Schema.boolean().default(false).description('调试模式：关闭时仅记录严重错误，用户输入错误只做友好提示不打印堆栈'),
  gameAliases: Schema.dict(Schema.string()).default({ cs2: '730', csgo: '730', '反恐精英': '730', dota2: '570', '刀塔': '570', pubg: '578080', '吃鸡': '578080', gta5: '271590', '老头环': '1245620', '法环': '1245620', bg3: '1086940', '博德3': '1086940', '星露谷': '413150', '大表哥2': '1174180' }).description('游戏简称 → Steam AppID 或完整游戏名；忽略大小写和空格，可自行补充'),
})
