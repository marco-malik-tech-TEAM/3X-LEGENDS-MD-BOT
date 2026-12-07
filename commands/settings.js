const settings = require('../settings');
const plugins = require('../lib/pluginLoader');

async function settingsCommand(sock, chatId, message) {
    const owners = settings.owners.map(o => `   • ${o.name}${o.number ? ` — +${o.number}` : ''}`).join('\n');

    // Custom commands (auto-detected from any folder) — shown here so a new command is visible right away
    let custom = '';
    try {
        const st = plugins.status();
        const on = st.commands.filter(c => !c.disabled);
        const off = st.commands.filter(c => c.disabled);
        custom = `\n\n🧩 *Custom Commands:* ${on.length}` + (off.length ? ` (${off.length} off)` : '');
        if (on.length) custom += '\n' + on.map(c => `   • ${settings.prefix}${c.name}${c.desc ? ` — ${c.desc.slice(0, 40)}` : ''}  _(${c.category})_`).join('\n');
        if (st.errors.length) custom += `\n⚠️ ${st.errors.length} file load nahi hui — admin panel → Commands dekhein.`;
    } catch (e) {}

    await sock.sendMessage(chatId, {
        text: `⚙️ *Bot Settings*\n\n🤖 *Bot Name:* ${settings.botName}\n👑 *Owners:*\n${owners}\n🔖 *Version:* ${settings.version}\n📦 *Pack Name:* ${settings.packname}\n🔰 *Prefix:* ${settings.prefix}\n⚡ *Mode:* ${settings.commandMode}${custom}\n\n${settings.footer}`
    }, { quoted: message });
}
module.exports = settingsCommand;
