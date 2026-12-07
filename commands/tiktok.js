'use strict';
const settings = require('../settings');
const { fetchMedia, getArgs, getQuotedText, pickUrl, sendVideo } = require('../lib/dl');
async function tiktokCommand(sock, chatId, message) {
    const url = pickUrl(getArgs(message)) || pickUrl(getQuotedText(message));
    if (!url || !/tiktok/i.test(url)) return sock.sendMessage(chatId, { text: '❌ TikTok link do.\nExample: .tiktok https://vt.tiktok.com/xxx' }, { quoted: message });
    try {
        await sock.sendMessage(chatId, { react: { text: '⏳', key: message.key } });
        const res = await fetchMedia('tiktok', url, ['hdplay', 'nowm', 'noWatermark', 'play', 'video', 'url']);
        await sendVideo(sock, chatId, message, res.buffer, `🎵 *${res.title || 'TikTok Video'}*\n\n${settings.botName}\n${settings.poweredBy}`);
        await sock.sendMessage(chatId, { react: { text: '✅', key: message.key } });
    } catch (e) {
        console.error('[tiktok]', e.message);
        await sock.sendMessage(chatId, { text: '❌ TikTok download fail ho gaya. Dobara try karo.' }, { quoted: message });
    }
}
module.exports = tiktokCommand;
