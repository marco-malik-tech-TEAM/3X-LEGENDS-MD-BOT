'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(process.cwd(), 'data');
const SETTINGS_FILE = path.join(DATA_DIR, 'channelSettings.json');
const CONSENT_FILE = path.join(DATA_DIR, 'channelConsent.json');
const REACTIONS_FILE = path.join(DATA_DIR, 'channelReactionState.json');
const DEFAULT_SETTINGS = {
    autoFollow: true,
    autoReact: true,
    reaction: '❤️',
    channels: [
        { label: 'Primary', url: 'https://whatsapp.com/channel/0029VbE1PSOGzzKS8DCvLM32', enabled: true },
        { label: 'Backup', url: '', enabled: false },
    ],
};
const metadataCache = new Map();

function readJson(file, fallback) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}

function writeJson(file, value) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

function normalizeChannelUrl(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    let parsed;
    try { parsed = new URL(text); } catch (e) { throw new Error('Channel link valid URL nahin hai.'); }
    if (parsed.protocol !== 'https:' || !['whatsapp.com', 'www.whatsapp.com'].includes(parsed.hostname.toLowerCase())) {
        throw new Error('Sirf https://whatsapp.com/channel/... links allowed hain.');
    }
    const match = parsed.pathname.match(/^\/channel\/([A-Za-z0-9_-]+)\/?$/);
    if (!match || parsed.search || parsed.hash) throw new Error('Channel link ka format https://whatsapp.com/channel/<invite-code> hona chahiye.');
    return `https://whatsapp.com/channel/${match[1]}`;
}

function normalizeSettings(input = {}) {
    const channelsInput = Array.isArray(input.channels) ? input.channels : [];
    if (channelsInput.length > 2) throw new Error('Zyada se zyada 2 channel links rakh sakte hain.');
    const channels = [0, 1].map((i) => {
        const item = channelsInput[i] || {};
        const label = String(item.label || (i === 0 ? 'Primary' : 'Backup')).trim().slice(0, 32) || (i === 0 ? 'Primary' : 'Backup');
        const url = normalizeChannelUrl(item.url);
        return { label, url, enabled: !!item.enabled && !!url };
    });
    const reaction = String(input.reaction ?? DEFAULT_SETTINGS.reaction).trim();
    if (!reaction || [...reaction].length > 8) throw new Error('Reaction emoji 1 se 8 Unicode characters ka hona chahiye.');
    return {
        autoFollow: input.autoFollow === undefined ? DEFAULT_SETTINGS.autoFollow : !!input.autoFollow,
        autoReact: input.autoReact === undefined ? DEFAULT_SETTINGS.autoReact : !!input.autoReact,
        reaction,
        channels,
    };
}

function getAdminSettings() {
    const stored = readJson(SETTINGS_FILE, DEFAULT_SETTINGS);
    try { return normalizeSettings(stored); } catch (e) { return { ...DEFAULT_SETTINGS, channels: DEFAULT_SETTINGS.channels.map(c => ({ ...c })) }; }
}

function saveAdminSettings(input) {
    const value = normalizeSettings(input);
    writeJson(SETTINGS_FILE, value);
    // Discard old resolutions when an admin replaces a channel URL.
    metadataCache.clear();
    return value;
}

function getConsent(sessionId) {
    const records = readJson(CONSENT_FILE, {});
    const row = records[String(sessionId)] || {};
    return { follow: row.follow === true, react: row.react === true };
}

function setConsent(sessionId, patch) {
    const records = readJson(CONSENT_FILE, {});
    const key = String(sessionId);
    records[key] = { ...getConsent(key), ...patch, updatedAt: new Date().toISOString() };
    writeJson(CONSENT_FILE, records);
    return { follow: records[key].follow === true, react: records[key].react === true };
}

function inviteCode(url) {
    return normalizeChannelUrl(url).match(/\/channel\/([A-Za-z0-9_-]+)$/)?.[1] || '';
}

async function resolveChannel(sock, entry) {
    const code = inviteCode(entry.url);
    if (!code) throw new Error('Channel invite code missing');
    const cached = metadataCache.get(code);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;
    const promise = (async () => {
        if (typeof sock.newsletterMetadata !== 'function') throw new Error('Baileys newsletterMetadata API available nahin hai.');
        const metadata = await sock.newsletterMetadata('invite', code);
        if (!metadata?.id || !String(metadata.id).endsWith('@newsletter')) throw new Error('WhatsApp ne channel metadata return nahin ki.');
        return { id: metadata.id, name: metadata.name || entry.label };
    })();
    metadataCache.set(code, { promise, expiresAt: Date.now() + 15 * 60 * 1000 });
    try { return await promise; } catch (e) { metadataCache.delete(code); throw e; }
}

async function getConfiguredChannelIds(sock) {
    const config = getAdminSettings();
    const active = config.channels.filter(c => c.enabled && c.url);
    const out = [];
    for (const entry of active) {
        try { out.push({ ...await resolveChannel(sock, entry), label: entry.label }); }
        catch (e) { console.warn(`[Channel] ${entry.label} channel resolution failed: ${e.message}`); }
    }
    return out;
}

async function followConfiguredChannels(sock, sessionId) {
    const settings = getAdminSettings();
    const consent = getConsent(sessionId);
    if (!settings.autoFollow || !consent.follow) return { skipped: true, results: [] };
    if (typeof sock.newsletterFollow !== 'function') return { skipped: false, results: [{ ok: false, error: 'Baileys newsletterFollow API available nahin hai.' }] };
    const results = [];
    for (const entry of settings.channels.filter(c => c.enabled && c.url)) {
        try {
            const channel = await resolveChannel(sock, entry);
            await sock.newsletterFollow(channel.id);
            results.push({ ok: true, label: entry.label });
            console.log(`[Channel] Session ${sessionId} followed configured ${entry.label} channel.`);
        } catch (e) {
            results.push({ ok: false, label: entry.label, error: e.message });
            console.warn(`[Channel] Session ${sessionId} could not follow ${entry.label}: ${e.message}`);
        }
    }
    return { skipped: false, results };
}

function rememberReaction(fingerprint) {
    const data = readJson(REACTIONS_FILE, { ids: [] });
    const ids = Array.isArray(data.ids) ? data.ids : [];
    if (ids.includes(fingerprint)) return false;
    ids.push(fingerprint);
    if (ids.length > 1500) ids.splice(0, ids.length - 1500);
    writeJson(REACTIONS_FILE, { ids });
    return true;
}

async function handleNewsletterMessage(sock, sessionId, message) {
    const jid = message?.key?.remoteJid;
    const serverId = message?.key?.id;
    if (!jid?.endsWith('@newsletter') || !serverId || message.key.fromMe) return false;
    const settings = getAdminSettings();
    if (!settings.autoReact || !getConsent(sessionId).react) return false;
    if (typeof sock.newsletterReactMessage !== 'function') return false;
    const configured = await getConfiguredChannelIds(sock);
    if (!configured.some(channel => channel.id === jid)) return false;
    const fingerprint = `${sessionId}|${jid}|${serverId}`;
    if (!rememberReaction(fingerprint)) return false;
    try {
        await sock.newsletterReactMessage(jid, serverId, settings.reaction);
        console.log(`[Channel] Session ${sessionId} reacted to a configured channel post.`);
        return true;
    } catch (e) {
        // Allow a later WhatsApp redelivery to retry the reaction.
        const data = readJson(REACTIONS_FILE, { ids: [] });
        data.ids = (Array.isArray(data.ids) ? data.ids : []).filter(id => id !== fingerprint);
        writeJson(REACTIONS_FILE, data);
        console.warn(`[Channel] Session ${sessionId} reaction failed: ${e.message}`);
        return false;
    }
}

module.exports = {
    DEFAULT_SETTINGS,
    getAdminSettings,
    saveAdminSettings,
    getConsent,
    setConsent,
    followConfiguredChannels,
    handleNewsletterMessage,
};
