'use strict';
const axios = require('axios');
const settings = require('../settings');
const config = require('../config');
const { getArgs } = require('../lib/dl');

// WhatsApp refuses documents above 2 GB, so that is the real ceiling (config.APK_MAX_BYTES). The file is
// handed to Baileys as a URL and streamed — it is never loaded into memory. Bigger files get a direct link.
const MAX_BYTES = config.APK_MAX_BYTES || 2000 * 1024 * 1024;

// .apk <app name>       — searches Android APK listings
// .apk ios <app name>   — returns an official Apple App Store search link
async function apkCommand(sock, chatId, message) {
    const q = getArgs(message);
    if (!q) return sock.sendMessage(chatId, { text: '❌ App ka naam likho.\nAndroid: .apk whatsapp\niPhone: .apk ios whatsapp' }, { quoted: message });
    const iosMode = /^(?:ios|iphone|ipad)(?:\s+|$)/i.exec(q);
    if (iosMode) {
        const appName = q.slice(iosMode[0].length).trim();
        if (!appName) return sock.sendMessage(chatId, { text: '❌ iPhone app ka naam likho.\nExample: .apk ios instagram' }, { quoted: message });
        const appStoreUrl = new URL('https://apps.apple.com/search');
        appStoreUrl.searchParams.set('term', appName);
        const text = `🍎 *Apple App Store search*\n📱 App: ${appName}\n🔗 Official iPhone/iPad results:\n${appStoreUrl.toString()}\n\nℹ️ iPhone par Android APK install nahi hoti. App Store se compatible iOS app install karein.`;
        return sock.sendMessage(chatId, { text }, { quoted: message });
    }
    try {
        await sock.sendMessage(chatId, { react: { text: '🔍', key: message.key } });
        const r = await axios.get(`https://ws75.aptoide.com/api/7/apps/search?query=${encodeURIComponent(q)}&limit=1`, { timeout: 30000 });
        const app = r.data?.datalist?.list?.[0];
        const path = app?.file?.path || app?.file?.path_alt;
        if (!app || !path) return sock.sendMessage(chatId, { text: '❌ Ye app nahi mila. Naam sahi likho.' }, { quoted: message });

        const size = app.size || app.file?.filesize || 0;
        const mb = size ? (size / 1024 / 1024).toFixed(1) + ' MB' : 'N/A';
        const caption = `📦 *${app.name}*\n🆔 ${app.package}\n🔖 Version: ${app.file?.vername || 'N/A'}\n💾 Size: ${mb}\n⭐ Rating: ${app.stats?.rating?.avg ?? 'N/A'}\n⬇️ Downloads: ${app.stats?.downloads ?? 'N/A'}\n\n${settings.botName}`;

        if (app.icon) await sock.sendMessage(chatId, { image: { url: app.icon }, caption: caption + '\n\n_APK bhej raha hoon (badi file mein thoda time lagta hai)..._' }, { quoted: message });
        else await sock.sendMessage(chatId, { text: caption }, { quoted: message });

        // Some listings do not report a size — ask the file server before sending.
        let realSize = size;
        if (!realSize) {
            try { const h = await axios.head(path, { timeout: 15000, maxRedirects: 5 }); realSize = Number(h.headers['content-length'] || 0); } catch (e) {}
        }
        if (realSize && realSize > MAX_BYTES) {
            return sock.sendMessage(chatId, { text: `⚠️ File WhatsApp ki 2 GB limit se badi hai (${(realSize / 1024 / 1024).toFixed(0)} MB). Direct link:\n${path}` }, { quoted: message });
        }
        await sock.sendMessage(chatId, {
            document: { url: path },
            mimetype: 'application/vnd.android.package-archive',
            fileName: `${app.name}.apk`,
        }, { quoted: message });
        await sock.sendMessage(chatId, { react: { text: '✅', key: message.key } });
    } catch (e) {
        await sock.sendMessage(chatId, { text: '❌ APK download fail ho gaya. Baad mein dobara try karo.' }, { quoted: message });
    }
}
module.exports = apkCommand;
