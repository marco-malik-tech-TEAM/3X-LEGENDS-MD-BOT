'use strict';

/**
 * View-once helpers — compatible with all current WhatsApp wrappers:
 *   viewOnceMessage        (legacy)
 *   viewOnceMessageV2      (2022+)
 *   viewOnceMessageV2Extension (audio / newer clients)
 *   <media>.viewOnce = true (flag inside image/video/audio message)
 * plus ephemeral / caption wrappers that can hide them.
 */

const WRAPPERS = [
    'viewOnceMessageV2Extension',
    'viewOnceMessageV2',
    'viewOnceMessage',
    'ephemeralMessage',
    'documentWithCaptionMessage',
    'editedMessage',
];
const VIEW_ONCE_WRAPPERS = ['viewOnceMessageV2Extension', 'viewOnceMessageV2', 'viewOnceMessage'];

// Peel every wrapper → { content, wasViewOnce }
function unwrap(msg) {
    let cur = msg;
    let wasViewOnce = false;
    for (let i = 0; i < 6 && cur; i++) {
        const key = WRAPPERS.find(k => cur[k]?.message);
        if (!key) break;
        if (VIEW_ONCE_WRAPPERS.includes(key)) wasViewOnce = true;
        cur = cur[key].message;
    }
    return { content: cur || {}, wasViewOnce };
}

// Remove only ephemeral/caption wrappers (so normal commands work in disappearing-message chats)
function unwrapEphemeral(msg) {
    let cur = msg;
    for (let i = 0; i < 4 && cur; i++) {
        const inner = cur.ephemeralMessage?.message || cur.documentWithCaptionMessage?.message;
        if (!inner) break;
        cur = inner;
    }
    return cur;
}

// Find the media node inside an (unwrapped) message
function findMedia(content) {
    for (const [field, type] of [['imageMessage', 'image'], ['videoMessage', 'video'], ['audioMessage', 'audio']]) {
        if (content?.[field]) return { node: content[field], type, field };
    }
    return null;
}

function isViewOnce(msg) {
    const { content, wasViewOnce } = unwrap(msg);
    const media = findMedia(content);
    return !!(media && (wasViewOnce || media.node.viewOnce));
}

// ── In-memory cache of view-once media (nothing is written to disk).
// New WhatsApp versions strip the media key from the quoted copy, so the ONLY reliable way is to
// download the media the moment it arrives and keep the bytes in RAM until .vv asks for them.
const CACHE_MAX = 60;
const MAX_BYTES = 100 * 1024 * 1024;
const cache = new Map();      // id → { key, message, buffer, type, node }

async function readStream(stream) {
    const chunks = []; let n = 0;
    for await (const c of stream) { n += c.length; if (n > MAX_BYTES) throw new Error('too big'); chunks.push(c); }
    return Buffer.concat(chunks);
}

// Download a media node. If WhatsApp's CDN says the file is gone (404/410), ask the sender's phone
// to re-upload it (Baileys updateMediaMessage) and retry once.
async function downloadMedia(entry, downloader, sock) {
    try {
        return await readStream(await downloader(entry.node, entry.type));
    } catch (e) {
        if (sock && typeof sock.updateMediaMessage === 'function' && entry.key) {
            try {
                const upd = await sock.updateMediaMessage({ key: entry.key, message: entry.message });
                const m = findMedia(unwrap(upd?.message || {}).content);
                if (m?.node) entry.node = m.node;
                return await readStream(await downloader(entry.node, entry.type));
            } catch (e2) { /* fall through to the original error */ }
        }
        throw e;
    }
}

async function cacheIfViewOnce(message, downloader, sock) {
    try {
        const id = message?.key?.id;
        if (!id || !message.message) return;
        const prev = cache.get(id);
        if (prev?.buffer) return;
        const { content, wasViewOnce } = unwrap(message.message);
        const media = findMedia(content);
        if (!media || !(wasViewOnce || media.node.viewOnce)) return;
        const entry = { key: message.key, message: message.message, node: media.node, type: media.type, buffer: null };
        cache.set(id, entry);
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
        if (!media.node.mediaKey) {
            console.log(`[vv] view-once ${media.type} ${id} arrived WITHOUT a media key (WhatsApp stripped it)`);
            return;
        }
        if (typeof downloader === 'function') {
            try {
                entry.buffer = await downloadMedia(entry, downloader, sock);
                console.log(`[vv] saved view-once ${media.type} ${id} (${(entry.buffer.length / 1024).toFixed(0)} KB)`);
            } catch (e) {
                console.log(`[vv] could not download view-once ${media.type} ${id}: ${e.message}`);
            }
        }
    } catch (e) {}
}

function getCached(id) {
    return id ? cache.get(id) : undefined;
}

module.exports = { unwrap, unwrapEphemeral, findMedia, isViewOnce, cacheIfViewOnce, getCached, downloadMedia };
