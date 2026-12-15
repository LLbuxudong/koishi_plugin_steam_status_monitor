"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Steam = void 0;
exports.object = object;
exports.items = items;
exports.text = text;
exports.number = number;
exports.friendCode = friendCode;
function object(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error('Steam 返回了无效数据');
    return value;
}
function items(value) {
    if (!Array.isArray(value))
        throw new Error('Steam 返回了无效列表');
    return value;
}
function text(value) { return typeof value === 'string' ? value : ''; }
function number(value) { return typeof value === 'number' && Number.isFinite(value) ? value : 0; }
function friendCode(steamid) {
    try {
        const val = BigInt(steamid) - 76561197960265728n;
        return val > 0n ? val.toString() : steamid;
    }
    catch {
        return steamid;
    }
}
class Steam {
    ctx;
    key;
    pending = new Map();
    profiles = new Map();
    constructor(ctx, key, ttl = 1800) {
        this.ctx = ctx;
        this.key = key.trim();
        this.ttl = ttl * 1000;
        const controller = new AbortController();
        this.signal = controller.signal;
        ctx.on('dispose', () => controller.abort());
    }
    async request(path, params = {}) {
        if (!this.key)
            throw new Error('请在插件配置中填写 Steam API Key');
        const token = JSON.stringify([path, params]);
        if (this.pending.has(token)) return this.pending.get(token);
        const task = require('./quota').schedule(this, async () => {
            try {
                const data = await this.ctx.http.get(`https://api.steampowered.com/${path}`, {
                    params: { ...params, key: this.key }, timeout: 15000, signal: this.signal, redirect: 'error',
                });
                this.signal.throwIfAborted();
                return object(data);
            } catch {
                throw new Error('Steam API 请求失败，请检查密钥、网络和资料隐私设置');
            }
        }).finally(() => this.pending.delete(token));
        this.pending.set(token, task);
        return task;
    }
    async resolve(input) {
        const raw = input.trim();
        if (/^7656119\d{10}$/.test(raw))
            return raw;
        if (/^\d{1,10}$/.test(raw))
            return (BigInt(raw) + 76561197960265728n).toString();
        const profile = /^https?:\/\/steamcommunity\.com\/profiles\/(\d{17})\/?(?:[?#].*)?$/.exec(raw);
        if (profile?.[1])
            return profile[1];
        const vanity = /^https?:\/\/steamcommunity\.com\/id\/([^/?#]+)\/?(?:[?#].*)?$/.exec(raw)?.[1];
        if (!vanity && !/^[\w-]{2,64}$/.test(raw))
            throw new Error('Steam 好友码或账号格式错误，请输入纯数字好友码（如 123456789）、SteamID64 或资料链接');
        const response = object((await this.request('ISteamUser/ResolveVanityURL/v1/', { vanityurl: vanity ?? raw })).response);
        const id = text(response.steamid);
        if (!/^\d{17}$/.test(id))
            throw new Error('未找到该 Steam 用户，请确认好友码或账号是否正确');
        return id;
    }
    async players(ids) {
        const result = [];
        for (const [id, entry] of this.profiles) if (entry.until <= Date.now()) this.profiles.delete(id);
        const unique = [...new Set(ids)].filter(id => !this.profiles.has(id));
        const cached = [...new Set(ids)].flatMap(id => this.profiles.get(id)?.player ?? []);
        for (let index = 0; index < unique.length; index += 100) {
            const response = object((await this.request('ISteamUser/GetPlayerSummaries/v2/', { steamids: unique.slice(index, index + 100).join(',') })).response);
            for (const entry of items(response.players)) {
                const player = object(entry);
                const steamid = text(player.steamid);
                if (!/^\d{17}$/.test(steamid))
                    throw new Error('Steam 返回了无效 SteamID');
                const avatar = text(player.avatarfull) || text(player.avatarmedium) || text(player.avatar);
                result.push({ steamid, name: text(player.personaname), state: number(player.personastate), game: text(player.gameid), gameName: text(player.gameextrainfo), avatar, lastOnline: number(player.lastlogoff) * 1000 });
            }
        }
        for (const player of result) this.profiles.set(player.steamid, { player, until: Date.now() + 55000 });
        return cached.concat(result);
    }
    async owned(id, refresh = false) {
        const [saved] = await this.ctx.database.get('steam_library', { steamid: id });
        if (!refresh && saved && Date.now() - saved.updated < this.ttl) return saved.games;
        const response = object((await this.request('IPlayerService/GetOwnedGames/v1/', { steamid: id, include_appinfo: '1', include_played_free_games: '1' })).response);
        if (response.game_count !== 0 && !Array.isArray(response.games))
            throw new Error('游戏库不可见，请公开游戏详情');
        const games = (response.games ?? []).map(entry => {
            const game = object(entry);
            return { appid: String(number(game.appid)), name: text(game.name), minutes: number(game.playtime_forever) };
        });
        await this.ctx.database.upsert('steam_library', [{ steamid: id, games, updated: Date.now() }]);
        return games;
    }
    async achievements(id, appid) {
        const stats = object((await this.request('ISteamUserStats/GetPlayerAchievements/v1/', { steamid: id, appid, l: 'schinese' })).playerstats);
        if (stats.success !== true)
            throw new Error('成就不可见或该游戏无成就');
        return items(stats.achievements ?? []).map(entry => {
            const item = object(entry);
            return { id: text(item.apiname), name: text(item.name) || text(item.apiname), unlocked: item.achieved === 1, time: number(item.unlocktime) };
        });
    }
}
exports.Steam = Steam;
