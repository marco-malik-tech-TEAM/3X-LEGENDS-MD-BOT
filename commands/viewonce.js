'use strict';
const { getBaileys } = require('../lib/baileys');
const settings = require('../settings');
const { unwrap, findMedia, getCached, downloadMedia } = require('../lib/viewonce');

/**
 * .vv — reply to a view-once photo / video / voice note; the bot re-sends it as normal media.
 * Works with every wrapper (V1, V2, V2-Extension, the new `viewOnce` flag) and with the newer
 * WhatsApp behaviour where the quoted copy has no media key: the bot keeps its own copy of every
 * view-once item that reaches it while it is online.
 */
async function viewOnceCommand(sock, chatId, message) {
    const { downloadContentFromMessage } = await getBaileys();
    const ctx = message.message?.extendedTextMessage?.contextInfo
        || message.message?.imageMessage?.contextInfo
        || message.message?.videoMessage?.contextInfo;

    if (!ctx?.quotedMessage && !ctx?.stanzaId) {
        return sock.sendMessage(chatId, { text: `❌ Kisi *view-once* photo, video ya voice note ko reply karke *${settings.prefix}vv* likho.` }, { quoted: message });
    }

    try {
        await sock.sendMessage(chatId, { react: { text: '👁️', key: message.key } });

        let buffer = null, media = null, wasViewOnce = false;

        // 1) copy kept by the bot when the media arrived (best: works even after it was opened/expired)
        const cached = getCached(ctx.stanzaId);
        if (cached) { buffer = cached.buffer; media = { node: cached.node, type: cached.type }; wasViewOnce = true; }

        // 2) the quoted payload that came with the reply
        if (!media || (!buffer && !media.node.mediaKey)) {
            const u = unwrap(ctx.quotedMessage || {});
            const m = findMedia(u.content);
            if (m?.node?.mediaKey) { media = m; wasViewOnce = u.wasViewOnce || !!m.node.viewOnce; }
        }

        // 3) the session's message store
        if ((!media || (!buffer && !media.node.mediaKey)) && sock.__store && ctx.stanzaId) {
            try {
                const stored = await sock.__store.loadMessage(chatId, ctx.stanzaId);
                if (stored?.message) {
                    const u = unwrap(stored.message);
                    const m = findMedia(u.content);
                    if (m?.node?.mediaKey) { media = m; wasViewOnce = u.wasViewOnce || !!m.node.viewOnce; }
                }
            } catch (e) {}
        }

        if (!media || (!buffer && !media.node.mediaKey)) {
            console.log(`[vv] nothing usable for ${ctx.stanzaId}: cached=${!!cached} quotedKeys=${Object.keys(ctx.quotedMessage || {}).join(',') || 'none'}`);
            return sock.sendMessage(chatId, {
                text: '❌ Ye message padh nahi saka.\nBot sirf wohi view-once khol sakta hai jo *bot online hone ke dauran* aaya ho. Naya view-once bhejo (ya bhejwao) aur foran us par *.vv* reply karo.\n\n_Agar phir bhi na khule: WhatsApp ne is message ki media key bheji hi nahi — admin panel → Live Logs mein "[vv]" wali lines dekhein._'
            }, { quoted: message });
        }
        if (!wasViewOnce && !media.node.viewOnce) {
            return sock.sendMessage(chatId, { text: '❌ Ye view-once message nahi hai.' }, { quoted: message });
        }

        if (!buffer) {
            const entry = {
                node: media.node, type: media.type,
                key: { remoteJid: chatId, id: ctx.stanzaId, participant: ctx.participant, fromMe: false },
                message: ctx.quotedMessage,
            };
            buffer = await downloadMedia(entry, downloadContentFromMessage, sock);
        }
        if (!buffer?.length) throw new Error('empty media');

        const caption = `👁️ *View Once — Unlocked*\n${media.node.caption ? `\n${media.node.caption}\n` : ''}\n⚡ ${settings.botName}`;
        const opts = { quoted: message };

        if (media.type === 'image') {
            await sock.sendMessage(chatId, { image: buffer, caption }, opts);
        } else if (media.type === 'video') {
            await sock.sendMessage(chatId, { video: buffer, caption, mimetype: media.node.mimetype || 'video/mp4' }, opts);
        } else {
            await sock.sendMessage(chatId, { audio: buffer, mimetype: media.node.mimetype || 'audio/ogg; codecs=opus', ptt: !!media.node.ptt }, opts);
        }
        await sock.sendMessage(chatId, { react: { text: '✅', key: message.key } });
    } catch (e) {
        console.error('[vv]', e.message);
        await sock.sendMessage(chatId, {
            text: '❌ View-once khul nahi saka. Shayad expire ho gaya ya WhatsApp server se hat gaya.'
        }, { quoted: message });
    }
}

module.exports = viewOnceCommand;
