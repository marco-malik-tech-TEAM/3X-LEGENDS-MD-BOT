'use strict';
const settings = require('../settings');
const { fetchMedia, getArgs, getQuotedText, pickUrl, sendVideo } = require('../lib/dl');
async function instagramCommand(sock, chatId, message) {
    const url = pickUrl(getArgs(message)) || pickUrl(getQuotedText(message));
    if (!url || !/instagram/i.test(url)) return sock.sendMessage(chatId, { text: '❌ Instagram reel/post ka link do.\nExample: .ig https://instagram.com/reel/xxx' }, { quoted: message });
    try {
        await sock.sendMessage(chatId, { react: { text: '⏳', key: message.key } });
        const res = await fetchMedia('instagram', url, ['video_url', 'video', 'mp4', 'url', 'download'], { video: true, allowImage: true });
        const caption = `📸 Instagram\n\n${settings.botName}\n${settings.poweredBy}`;
        if (['jpg', 'png', 'gif'].includes(res.kind)) await sock.sendMessage(chatId, { image: res.buffer, caption }, { quoted: message });
        else await sendVideo(sock, chatId, message, res.buffer, caption);
        await sock.sendMessage(chatId, { react: { text: '✅', key: message.key } });
    } catch (e) {
        console.error('[instagram]', e.message);
        await sock.sendMessage(chatId, { text: '❌ Instagram download fail ho gaya (private post ho sakta hai).' }, { quoted: message });
    }
}
module.exports = instagramCommand;
