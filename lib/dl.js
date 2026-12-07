'use strict';
/**
 * Downloader core — 3X LEGENDS MINI BOT
 * ─ Many public APIs are tried one after another (list lives in data/apis.json, editable from the admin panel).
 * ─ The media is DOWNLOADED to a Buffer on the server, checked (not an HTML/JSON error page, real MP4/MP3 header),
 *   re-encoded with ffmpeg if WhatsApp could not play it, and only then sent. This fixes
 *   "This video isn't available because something is wrong with the video file".
 */
const axios = require('axios');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const enc = encodeURIComponent;
const DEFAULT_APIS = {
    ytmp3: [
        'https://api.siputzx.my.id/api/d/ytmp3?url={u}',
        'https://api.vreden.my.id/api/ytmp3?url={u}',
        'https://api.ryzendesu.vip/api/downloader/ytmp3?url={u}',
        'https://api.davidcyriltech.my.id/download/ytmp3?url={u}',
        'https://api.giftedtech.co.ke/api/download/ytmp3?apikey=gifted&url={u}',
        'https://api.agatz.xyz/api/ytmp3?url={u}',
        'https://api.dreaded.site/api/ytdl/audio?url={u}',
    ],
    ytmp4: [
        'https://api.siputzx.my.id/api/d/ytmp4?url={u}',
        'https://api.vreden.my.id/api/ytmp4?url={u}',
        'https://api.ryzendesu.vip/api/downloader/ytmp4?url={u}',
        'https://api.davidcyriltech.my.id/download/ytmp4?url={u}',
        'https://api.giftedtech.co.ke/api/download/ytmp4?apikey=gifted&url={u}',
        'https://api.agatz.xyz/api/ytmp4?url={u}',
        'https://api.dreaded.site/api/ytdl/video?url={u}',
    ],
    tiktok: [
        'https://www.tikwm.com/api/?url={u}&hd=1',
        'https://api.siputzx.my.id/api/d/tiktok?url={u}',
        'https://api.vreden.my.id/api/tiktok?url={u}',
        'https://api.ryzendesu.vip/api/downloader/ttdl?url={u}',
        'https://api.davidcyriltech.my.id/download/tiktok?url={u}',
        'https://api.giftedtech.co.ke/api/download/tiktok?apikey=gifted&url={u}',
    ],
    instagram: [
        'https://api.siputzx.my.id/api/d/instagram?url={u}',
        'https://api.vreden.my.id/api/instagram?url={u}',
        'https://api.ryzendesu.vip/api/downloader/igdl?url={u}',
        'https://api.davidcyriltech.my.id/instagram?url={u}',
        'https://api.giftedtech.co.ke/api/download/instadl?apikey=gifted&url={u}',
    ],
    facebook: [
        'https://api.siputzx.my.id/api/d/facebook?url={u}',
        'https://api.vreden.my.id/api/fbdl?url={u}',
        'https://api.ryzendesu.vip/api/downloader/fbdl?url={u}',
        'https://api.davidcyriltech.my.id/facebook?url={u}',
        'https://api.giftedtech.co.ke/api/download/facebook?apikey=gifted&url={u}',
    ],
};

function apiList(type) {
    try {
        const f = path.join(process.cwd(), 'data', 'apis.json');
        if (fs.existsSync(f)) {
            const j = JSON.parse(fs.readFileSync(f, 'utf8'));
            if (Array.isArray(j[type]) && j[type].length) return j[type];
        }
    } catch (e) {}
    return DEFAULT_APIS[type] || [];
}

const MEDIA_KEYS = ['url', 'download', 'download_url', 'downloadUrl', 'dl', 'link', 'play', 'hdplay', 'wmplay', 'video', 'video_url', 'videoUrl', 'mp4', 'mp3', 'audio', 'audio_url', 'nowm', 'noWatermark', 'hd', 'sd', 'src'];
const isHttp = s => typeof s === 'string' && /^https?:\/\//i.test(s);
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

function extract(json, prefer = []) {
    let title = '';
    const found = [];
    const walk = (o, key) => {
        if (!o) return;
        if (typeof o === 'string') { if (isHttp(o) && MEDIA_KEYS.includes(key)) found.push({ key, url: o }); return; }
        if (Array.isArray(o)) { o.forEach(x => walk(x, key)); return; }
        if (typeof o === 'object') {
            if (!title && typeof o.title === 'string') title = o.title;
            for (const k of Object.keys(o)) walk(o[k], k);
        }
    };
    walk(json, '');
    const order = [...prefer, ...MEDIA_KEYS];
    found.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    const all = [...new Set(found.map(f => f.url))];
    return { url: all[0] || null, all, title };
}

// ── file helpers ───────────────────────────────────────────────
const tmp = ext => path.join(os.tmpdir(), `3xl-${crypto.randomBytes(8).toString('hex')}.${ext}`);
const rm = f => fs.promises.unlink(f).catch(() => {});
function ffmpeg(args) {
    return new Promise((resolve, reject) => {
        const c = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args]);
        let err = '';
        c.stderr.on('data', d => { err += d; });
        c.on('error', reject);
        c.on('close', code => code === 0 ? resolve() : reject(new Error('ffmpeg: ' + err.slice(-200))));
    });
}

function sniff(buf) {
    if (!buf || buf.length < 16) return 'bad';
    const head = buf.slice(0, 16).toString('latin1');
    if (buf.slice(4, 8).toString('latin1') === 'ftyp') return 'mp4';
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
    if (head.startsWith('ID3') || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return 'mp3';
    if (head.startsWith('OggS')) return 'ogg';
    if (head.startsWith('RIFF')) return 'riff';
    if (head.startsWith('\xff\xd8\xff')) return 'jpg';
    if (head.startsWith('\x89PNG')) return 'png';
    if (head.startsWith('GIF8')) return 'gif';
    if (head.startsWith('PK')) return 'zip';
    if (/^\s*[<{\[]/.test(buf.slice(0, 40).toString('utf8'))) return 'text';
    return 'unknown';
}

// Download a URL into a Buffer and make sure it is real media
async function downloadBuffer(url, { maxBytes = 120 * 1024 * 1024, referer } = {}) {
    const r = await axios.get(url, {
        responseType: 'arraybuffer', timeout: 120000, maxContentLength: maxBytes, maxBodyLength: maxBytes,
        headers: { 'User-Agent': UA, Accept: '*/*', ...(referer ? { Referer: referer } : {}) },
        maxRedirects: 8,
    });
    const buf = Buffer.from(r.data);
    const kind = sniff(buf);
    if (kind === 'text' || kind === 'bad') throw new Error('server returned a non-media page');
    return { buf, kind, type: String(r.headers['content-type'] || '') };
}

// Make sure a video plays everywhere (H.264 + AAC in MP4, faststart)
async function normalizeVideo(buf, kind) {
    const input = tmp(kind === 'webm' ? 'webm' : 'mp4');
    const output = tmp('mp4');
    try {
        await fs.promises.writeFile(input, buf);
        await ffmpeg(['-i', input, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p',
            '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', output]);
        return await fs.promises.readFile(output);
    } finally { await rm(input); await rm(output); }
}
async function normalizeAudio(buf) {
    const input = tmp('bin');
    const output = tmp('mp3');
    try {
        await fs.promises.writeFile(input, buf);
        await ffmpeg(['-i', input, '-vn', '-c:a', 'libmp3lame', '-b:a', '128k', output]);
        return await fs.promises.readFile(output);
    } finally { await rm(input); await rm(output); }
}
// Quick check that ffmpeg can actually read the file
async function playable(buf, ext) {
    const input = tmp(ext);
    try {
        await fs.promises.writeFile(input, buf);
        await ffmpeg(['-v', 'error', '-i', input, '-t', '1', '-f', 'null', '-']);
        return true;
    } catch (e) { return false; } finally { await rm(input); }
}

/**
 * fetchMedia(type, link, prefer) → { buffer, kind, title, url }
 * Walks every API and every URL they return until one gives a real, playable file.
 */
async function fetchMedia(type, link, prefer = [], opts = {}) {
    const wantAudio = type === 'ytmp3';
    const wantVideo = ['ytmp4', 'tiktok', 'facebook'].includes(type) || opts.video;
    let lastErr = null;
    const tried = [];
    for (const tpl of apiList(type)) {
        const endpoint = tpl.replace('{u}', enc(link));
        let res;
        try {
            const r = await axios.get(endpoint, { timeout: 40000, headers: { 'User-Agent': UA, Accept: 'application/json,*/*' } });
            res = extract(r.data, prefer);
        } catch (e) { lastErr = e; tried.push(new URL(endpoint).host + ': ' + (e.response?.status || e.code || e.message)); continue; }
        for (const mediaUrl of res.all.slice(0, 4)) {
            try {
                let { buf, kind } = await downloadBuffer(mediaUrl, { referer: link });
                if (wantVideo) {
                    if (kind === 'mp3' || kind === 'ogg') continue;       // got audio only
                    if (kind === 'jpg' || kind === 'png' || kind === 'gif') { if (opts.allowImage) return { buffer: buf, kind, title: res.title, url: mediaUrl }; continue; }
                    if (kind !== 'mp4' || !(await playable(buf, 'mp4'))) buf = await normalizeVideo(buf, kind);
                    else if (buf.length < 4 * 1024 * 1024 || opts.alwaysEncode) { /* small mp4 is fine as-is */ }
                    return { buffer: buf, kind: 'mp4', title: res.title, url: mediaUrl };
                }
                if (wantAudio) {
                    if (kind !== 'mp3') buf = await normalizeAudio(buf);
                    return { buffer: buf, kind: 'mp3', title: res.title, url: mediaUrl };
                }
                return { buffer: buf, kind, title: res.title, url: mediaUrl };
            } catch (e) { lastErr = e; tried.push('file: ' + (e.response?.status || e.message).toString().slice(0, 60)); }
        }
    }
    // Last resort for YouTube: direct extraction if the optional package is installed
    if (type === 'ytmp3' || type === 'ytmp4') {
        try {
            const r = await ytdlDirect(link, type === 'ytmp3');
            if (r) return r;
        } catch (e) { lastErr = e; tried.push('ytdl: ' + e.message.slice(0, 60)); }
    }
    const err = new Error('All download sources failed: ' + tried.slice(-6).join(' | '));
    err.cause = lastErr;
    console.error('[dl]', type, err.message);
    throw err;
}

async function ytdlDirect(link, audioOnly) {
    let ytdl;
    try { ytdl = require('@distube/ytdl-core'); } catch (e) { return null; }
    const stream = ytdl(link, audioOnly
        ? { filter: 'audioonly', quality: 'highestaudio', highWaterMark: 1 << 25 }
        : { filter: f => f.hasVideo && f.hasAudio && f.container === 'mp4', quality: 'highest', highWaterMark: 1 << 25 });
    const chunks = [];
    for await (const c of stream) { chunks.push(c); if (chunks.length > 5000) break; }
    let buf = Buffer.concat(chunks);
    if (audioOnly) buf = await normalizeAudio(buf);
    return { buffer: buf, kind: audioOnly ? 'mp3' : 'mp4', title: '', url: link };
}

const getText = (m) => m.message?.conversation || m.message?.extendedTextMessage?.text || m.message?.imageMessage?.caption || m.message?.videoMessage?.caption || '';
const getArgs = (m) => getText(m).trim().split(/\s+/).slice(1).join(' ').trim();

// Reply text of a quoted message (so ".tiktok" works when replying to a link)
function getQuotedText(m) {
    const q = m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    return q?.conversation || q?.extendedTextMessage?.text || '';
}
const pickUrl = (s) => (String(s || '').match(/https?:\/\/[^\s]+/) || [])[0] || '';

// WhatsApp video limit is ~64 MB on stable accounts; above that send as a document
async function sendVideo(sock, chatId, message, buffer, caption) {
    const mb = buffer.length / 1048576;
    if (mb > 95) throw new Error('video too large for WhatsApp (' + mb.toFixed(0) + ' MB)');
    if (mb > 60) return sock.sendMessage(chatId, { document: buffer, mimetype: 'video/mp4', fileName: 'video.mp4', caption }, { quoted: message });
    return sock.sendMessage(chatId, { video: buffer, mimetype: 'video/mp4', caption }, { quoted: message });
}

module.exports = { fetchMedia, extract, getText, getArgs, getQuotedText, pickUrl, sendVideo, downloadBuffer, apiList, DEFAULT_APIS };
