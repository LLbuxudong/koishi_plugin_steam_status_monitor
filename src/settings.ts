import type { Context } from 'koishi'
import { Config, type Config as ConfigType } from './config'
import { object } from './api'

// Runtime-mutable plugin settings persisted in the plugin's own table. The config
// object identity never changes, so Monitor/commands/store that hold a reference
// always observe the latest values; load() and update() mutate it in place.
export class Runtime {
  readonly config: ConfigType

  constructor(private readonly ctx: Context, base: ConfigType) {
    this.config = { ...base }
  }

  async load() {
    const row = (await this.ctx.database.get('steam_config', { id: 'settings' }))[0]
    if (row?.data) {
      try { Object.assign(this.config, JSON.parse(row.data)) }
      catch { this.ctx.logger('steam-status-monitor').warn('已忽略无法解析的持久化设置') }
    }
  }

  async update(next: ConfigType) {
    Object.assign(this.config, next)
    await this.ctx.database.upsert('steam_config', [{ id: 'settings', data: JSON.stringify(this.config) }])
  }
}

const WHITELIST = [
  'apiKey', 'itadKey', 'interval', 'quitDelay', 'maxGroupSize', 'timezone',
  'rankHour', 'quietStart', 'quietEnd', 'notifyPresence', 'ownedNotify', 'achievementNotify',
  'ownedInterval', 'image', 'allowCrossGroupInspect', 'debug', 'gameAliases',
] as const

// Parse an untrusted settings patch into a full, validated config. Empty secrets
// keep the current value so the form can omit them without erasing the key.
export function parseSettings(input: unknown, current: ConfigType): ConfigType {
  const patch = object(input)
  const picked: Record<string, unknown> = {}
  for (const key of WHITELIST) if (key in patch) picked[key] = patch[key]
  const merged = { ...current, ...picked }
  if (typeof merged.apiKey !== 'string' || !merged.apiKey) merged.apiKey = current.apiKey
  if (typeof merged.itadKey !== 'string' || !merged.itadKey) merged.itadKey = current.itadKey
  // The cast only feeds untrusted input into the schema; Config() is the real validator.
  return Config(merged)
}

// Mask secrets so an open page never echoes a key back to the client.
export function settingsView(config: ConfigType) {
  const { apiKey, itadKey, ...rest } = config
  return { apiKeySet: Boolean(apiKey), itadKeySet: Boolean(itadKey), ...rest }
}
