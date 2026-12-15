"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchImage = fetchImage;
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
// 图片缓存：最多 100 张，保留一周。游戏缩略图和头像体积小、变化少，本地缓存可避免每次渲染都回源 Steam CDN。
const MAX_IMAGES = 100;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
function cacheDir(ctx) {
    return (0, node_path_1.join)(ctx.baseDir, 'cache', 'steam-images');
}
function cachePath(ctx, url) {
    const hash = (0, node_crypto_1.createHash)('sha1').update(url).digest('hex');
    const ext = /\.(jpe?g|png|webp|gif)$/i.test(url) ? (0, node_path_1.extname)(url).toLowerCase() : '.jpg';
    return (0, node_path_1.join)(cacheDir(ctx), hash + ext);
}
function inline(buf) {
    let type;
    if (buf.length < 16) return '';
    if (buf.readUInt32BE(0) === 0x89504e47) type = 'png';
    else if (buf.readUInt16BE(0) === 0xffd8) type = 'jpeg';
    else if (buf.toString('ascii', 0, 3) === 'GIF') type = 'gif';
    else if (buf.toString('ascii', 8, 12) === 'WEBP') type = 'webp';
    else return '';
    return `data:image/${type};base64,${buf.toString('base64')}`;
}
async function prune(ctx) {
    try {
        const dir = cacheDir(ctx);
        const now = Date.now();
        const kept = [];
        for (const name of await (0, promises_1.readdir)(dir)) {
            const path = (0, node_path_1.join)(dir, name);
            const info = await (0, promises_1.stat)(path);
            if (now - info.mtimeMs > MAX_AGE_MS)
                await (0, promises_1.unlink)(path);
            else
                kept.push({ path, mtime: info.mtimeMs });
        }
        kept.sort((a, b) => b.mtime - a.mtime);
        for (const item of kept.slice(MAX_IMAGES))
            await (0, promises_1.unlink)(item.path);
    }
    catch {
        ctx.logger('steam-status-monitor').debug('图片缓存清理未完成');
    }
}
// 部分 CDN 以 200 返回错误页，不能当作头像缓存。
async function fetchImage(ctx, url) {
    if (!/^https?:\/\//.test(url))
        return url;
    try {
        const file = cachePath(ctx, url);
        try {
            const info = await (0, promises_1.stat)(file);
            if (Date.now() - info.mtimeMs < MAX_AGE_MS) {
                const cached = inline(await (0, promises_1.readFile)(file));
                if (cached) return cached;
            }
        }
        catch {
            ctx.logger('steam-status-monitor').debug('图片缓存未命中');
        }
        const data = await ctx.http.get(url, { responseType: 'arraybuffer', timeout: 10000 });
        const buf = Buffer.from(data);
        const result = inline(buf);
        if (!result) return '';
        await (0, promises_1.mkdir)(cacheDir(ctx), { recursive: true });
        await (0, promises_1.writeFile)(file, buf);
        await prune(ctx);
        return result;
    }
    catch {
        return '';
    }
}
