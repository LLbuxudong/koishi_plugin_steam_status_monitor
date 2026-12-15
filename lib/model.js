"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.models = models;
exports.groupId = groupId;
exports.dayStart = dayStart;
exports.rankDayStart = rankDayStart;
function models(ctx) {
    ctx.model.extend('steam_watch', { id: 'unsigned', platform: 'string', channel: 'string', bot: 'string', steamid: 'string', owner: 'string', nickname: 'string' }, { autoInc: true, unique: [['platform', 'channel', 'steamid']] });
    ctx.model.extend('steam_group', {
        id: 'string', platform: 'string', channel: 'string', bot: 'string',
        enabled: { type: 'boolean', initial: true },
        achievements: { type: 'boolean', initial: true },
        owned: { type: 'boolean', initial: true },
        rank: 'boolean',
        lastRank: 'string',
        maxSize: 'unsigned',
        quietStart: 'integer',
        quietEnd: 'integer',
        notifyPresence: 'boolean',
        image: 'boolean',
    });
    ctx.model.extend('steam_state', {
        avatar: 'text',
        steamid: 'string', name: 'string', game: 'string', gameName: 'string', state: 'integer', started: 'double', pending: 'double', next: 'double', seen: 'double',
        owned: 'list', ownedReady: 'boolean', ownedAt: 'double', achievements: 'list', achievementGame: 'string', achievementAt: 'double',
    }, { primary: 'steamid' });
    ctx.model.extend('steam_record', { id: 'unsigned', steamid: 'string', game: 'string', name: 'string', start: 'double', end: 'double', channels: 'list' }, { autoInc: true });
    ctx.model.extend('steam_block', { id: 'string', kind: 'string', value: 'string' });
    ctx.model.extend('steam_owned_grace', { id: 'string', steamid: 'string', game: 'string', removed: 'double' });
    ctx.model.extend('steam_budget', { id: 'string', day: 'double', calls: 'unsigned' });
    ctx.model.extend('steam_notification', { id: 'unsigned', channel: 'string', message: 'text', due: 'double', attempts: 'unsigned' }, { autoInc: true });
    ctx.model.extend('steam_final_achievement', { id: 'string', steamid: 'string', game: 'string', name: 'string', player: 'string', baseline: 'list', due: 'double' });
    ctx.model.extend('steam_library', { steamid: 'string', games: 'json', updated: 'double' }, { primary: 'steamid' });
    ctx.model.extend('steam_cooldown', { id: 'string', until: 'double' });
}
function groupId(platform, channel) { return `${platform}:${channel}`; }
function dayStart(now, offset) {
    const shift = offset * 3600000;
    return Math.floor((now + shift) / 86400000) * 86400000 - shift;
}
// 排行榜按本地凌晨 4 点结算，跨午夜的游戏计入上一「游戏日」
function rankDayStart(now, offset) {
    const shift = (offset - 4) * 3600000;
    return Math.floor((now + shift) / 86400000) * 86400000 - shift;
}
