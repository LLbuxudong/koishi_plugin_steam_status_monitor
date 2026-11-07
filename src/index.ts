import type { Context } from 'koishi'
import { Config } from './config'
import { models } from './model'
import { Monitor } from './monitor'
import { commands } from './commands'
import { storeCommands } from './store'
import { web } from './web'
import { Runtime } from './settings'

export { Config }
export const name = 'steam-status-monitor'
export const inject = { required: ['database', 'http'], optional: ['puppeteer'] }
export const usage = '配置 Steam API Key 后，在群内使用 steam addid 添加监控。管理命令需要权限等级 3。'
export async function apply(ctx: Context, config: Config) {
  models(ctx)
  const runtime = new Runtime(ctx, config)
  await runtime.load()
  const monitor = new Monitor(ctx, runtime.config)
  commands(ctx, monitor)
  storeCommands(ctx, runtime.config)
  web(ctx, monitor, runtime)
  ctx.on('ready', () => { ctx.setInterval(() => monitor.tick(), 15000); return monitor.tick() })
}
