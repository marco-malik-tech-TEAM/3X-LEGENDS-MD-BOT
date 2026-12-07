# 𓆩 3X LEGENDS MINI BOT — Public Multi-User WhatsApp Bot 𓆪

> 👑 **Owners:** MARCO MALIK • WAQAR WRITES • MALIK ZIA
> ⚡ **Powered by** MARCO MALIK • WAQAR WRITES • MALIK ZIA

A full public WhatsApp bot platform where **unlimited users** can connect their own WhatsApp accounts independently. Built with `@whiskeysockets/baileys` 7.1.0, Express, and Socket.IO.

---

## 🌟 Features

- **Unlimited users** — anyone can connect without limits
- **QR Code** connection — scan with WhatsApp camera
- **Pairing Code** — enter phone number, get code in WhatsApp Linked Devices
- **100% Private** — each user's session is isolated, no one sees others' data
- **Auto-reconnect** — sessions survive server restarts
- **80+ commands** — full bot feature set preserved
- **Professional web UI** — dark themed, mobile-friendly
- **WhatsApp Channel controls** — two admin-managed links, per-account follow/reaction opt-in, and configurable post reactions

---

## 🚀 Quick Start

### 1. Install Requirements

```bash
# Install Node.js 18+ and npm first, then:
npm install
# or if there are peer dependency warnings:
npm install --legacy-peer-deps
```

### 2. Install ffmpeg (required for stickers)

```bash
# Ubuntu/Debian (VPS)
sudo apt update && sudo apt install -y ffmpeg

# CentOS/RHEL
sudo yum install -y ffmpeg

# macOS
brew install ffmpeg
```

### 3. Start the Server

```bash
npm start
```

Open your browser at: `http://localhost:3000`

---

## 🌐 Connecting to the Bot

### Method 1: QR Code
1. Open the website
2. Click **"Generate QR Code"**
3. Open WhatsApp → Settings → Linked Devices → Link a Device
4. Scan the QR code

### Method 2: Pairing Code
1. Open the website
2. Click the **"Pairing Code"** tab
3. Enter your phone number with country code (e.g., `923001234567`)
4. Click **"Get Pairing Code"**
5. Open WhatsApp → Settings → Linked Devices → Link with Phone Number
6. Enter the 8-digit code shown on the website

### After Connecting
- The website will show **"Connected Successfully!"**
- Your bot is now active — you can close the browser tab
- The bot keeps running on the server

### WhatsApp Channel feature — account-owner opt-in
The admin manages up to two WhatsApp Channel invite links in **`/admin` → Settings → WhatsApp Channel Setup**. Enabled links are applied to connected accounts only after that account's owner sends `.channel follow on` from the linked WhatsApp account. Channel-post reactions require separate consent with `.channel react on`. Use `.channel status` to check consent, and `.channel follow off` / `.channel react off` to stop future automatic actions. The bot does not display channel links in chat.

Both enabled links are attempted for opted-in accounts, so a backup can remain available if the primary channel becomes unavailable. Replacing a link does not automatically unfollow the previous channel; the account owner can unfollow that channel in WhatsApp. Admin settings are applied to connected opted-in sessions in the background and are also checked again whenever sessions reconnect.

Automatic reactions are limited to new posts delivered by WhatsApp while the account is connected, and repeated deliveries are deduplicated. This project uses the Baileys WhatsApp Web protocol library rather than the official WhatsApp Business Platform; WhatsApp can change or limit the protocol, and automated actions may carry account restrictions. Each account owner should choose whether to opt in.

---

## 🧩 Custom commands (auto-detect) & Admin Panel — v4.2

**Nayi command banana:** Admin panel (`/admin`) → Files → jis folder mein ho wahan **⚡ New Command**.
Ya kisi bhi folder (`commands/`, `plugins/`, apna folder) mein `.js` file upload karo — format `plugins/README.md` mein hai.
Bot file ko khud dekhta hai → command chalti hai → `.menu` mein judti hai → `.settings` aur Commands tab mein dikhti hai.
Naya upload ho ya restart — dono par apne aap. Commands tab se kisi command ko On/Off bhi kar sakte ho.

**Upload kahan jaata hai:** jis folder ke andar ho (breadcrumb mein dikhta hai) file usi ke andar jaati hai;
root par ho to root par. Multiple files aur poora folder bhi upload hota hai (📂 Upload Folder).

**Badi files (3–5 GB):** upload seedha disk par stream hota hai (RAM nahi bharti). Limit `config.MAX_UPLOAD_BYTES`
(default 5 GB, env `MAX_UPLOAD_GB=3` se badal sakte ho). Server par utni free disk / Railway volume chahiye,
aur beech ka proxy/host apni limit laga sakta hai.
`.apk` command WhatsApp ke 2 GB document-limit tak file bhejti hai (WhatsApp isse badi file allow hi nahi karta); usse badi par direct link deti hai.

**Safety:** `.js` / `.json` file agar syntax-error wali ho to panel se save nahi hoti. Restart par agar koi file kharab mili
to purana chalta hua code hi chalta rahta hai aur error dikhta hai.

**View-once (`.vv`):** bot online ho tab aane wala view-once turant RAM mein save ho jaata hai; `.vv` us par reply karo.
Logs mein `[vv]` lines dikhti hain ki WhatsApp ne media diya ya nahi.

---

## 📁 File Structure

```
3X-LEGENDS-MINI-BOT/
├── server.js           ← Web server (Express + Socket.IO)
├── sessionManager.js   ← Multi-session manager
├── main.js             ← All bot command handlers
├── settings.js         ← Bot configuration
├── config.js           ← System config
├── package.json        ← Dependencies
├── public/
│   ├── index.html      ← Connect UI
│   ├── style.css       ← Dark theme styling
│   └── app.js          ← Frontend Socket.IO client
├── commands/           ← 70+ command files
├── lib/                ← Helper libraries
├── data/               ← JSON data storage
├── sessions/           ← Per-user session files (auto-created)
└── temp/               ← Temporary media files (auto-cleaned)
```

---

## ⚙️ Configuration (settings.js)

```js
const owners = [
    { name: 'MARCO MALIK',  number: '923377857866' },
    { name: 'WAQAR WRITES', number: '923497083071' },
    { name: 'MALIK ZIA',    number: '923136302967' },
];
const botName = '3X LEGENDS MINI BOT';
```

Everything else (`.owner`, `.alive`, `.help`, `.staff`, sticker pack name, footer
credits, website) is generated automatically from these values.

Optional API keys: `removeBgApiKey` (for `.removebg`) and `giphyApiKey` (for `.gif`).
They can also be passed with the `REMOVEBG_API_KEY` / `GIPHY_API_KEY` environment variables.

---

## 🖥️ Hosting on a VPS / Panel

### Using PM2 (recommended)

```bash
# Install PM2
npm install -g pm2

# Start the bot
pm2 start server.js --name "3x-legends-mini-bot"

# Save process list
pm2 save

# Auto-start on reboot
pm2 startup
```

### Using a Reverse Proxy (Nginx)

```nginx
server {
    listen 80;
    server_name yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

---

## 📋 All Commands

### Info
`.ping` `.alive` `.bot` `.help` `.menu` `.owner` `.settings` `.github` `.staff` `.news`

### Group Management (Admin required)
`.kick` `.promote` `.demote` `.mute` `.unmute` `.tagall` `.tagnotadmin` `.hidetag`
`.open` `.close` `.resetlink` `.groupinfo` `.setpp`

### Group Protection
`.antilink on/off` `.antibadword on/off` `.antitag on/off` `.antidelete on/off`
`.anticall on/off` `.warn` `.warnings` `.welcome on/off` `.goodbye on/off`

### Auto Features
`.autostatus on/off` `.autoread on/off` `.autotyping on/off`
`.chatbot on/off` `.pmblocker on/off` `.areact on/off`

### Stickers & Images
`.s` on a **video** makes a *sound sticker* (first 10 s, with audio). Needs a Baileys build that provides `sock.sendSoundSticker`; on stock Baileys the bot sends a normal animated sticker and says so.

`.sticker` `.s` `.attp` `.take` `.steal` `.simage` `.crop`
`.blur` `.removebg` `.imagine` `.sora`
`.metallic` `.ice` `.snow` `.neon` `.fire` `.glitch` `.matrix`

### Media Downloads
`.play` `.song` `.spotify` `.tiktok` `.instagram` `.ig`
`.facebook` `.fb` `.gif` `.ss`

### Fun
`.joke` `.quote` `.fact` `.meme` `.truth` `.dare` `.8ball` `.ship`
`.simp` `.stupid` `.compliment` `.insult` `.flirt` `.shayari`
`.roseday` `.goodnight` `.gn`

### Games
`.ttt` `.tictactoe` `.move <1-9>` `.hangman` `.guess <letter>` `.trivia` `.answer <text>`

### Social
`.tts` `.translate` `.lyrics` `.igs` `.emojimix`
`.nom` `.poke` `.cry` `.kiss` `.pat` `.hug` `.wink`

### Owner Only
`.sudo` `.unsudo` `.mode public/private` `.anticall` `.cleartmp`
`.vv` (alias `.vv2` `.rvo` `.viewonce`) — reply to a view-once photo/video/voice note and the bot re-sends it as normal media. Supports all current WhatsApp view-once formats (V1, V2, V2-Extension, `viewOnce` flag).

### AI
`.ai` `.gpt` `.imagine` `.sora`

---

## 🔒 Privacy & Security

- Each user gets a unique session UUID
- Session files stored in `sessions/<uuid>/` — never shared
- No logs of phone numbers anywhere in the UI
- After connect, UI auto-resets — no history shown
- PM Blocker protects against unwanted DMs

---

## ❗ Requirements

| Requirement | Min Version |
|------------|-------------|
| Node.js    | 18+         |
| npm        | 7+          |
| RAM        | 512MB       |
| ffmpeg     | Any         |
| OS         | Linux/Mac/Windows |

---

## 📞 Credits

**3X LEGENDS MINI BOT** — Powered by **MARCO MALIK • WAQAR WRITES • MALIK ZIA**  
Built on [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys)


## 📱 Install on Android and iPhone

The connect page (`/`) and Admin Panel (`/admin`) are installable web apps (PWA) that use the same dashboard on Android and iPhone. Serve the project over **HTTPS** (localhost is allowed for development), then:

- **Android:** open the site in Chrome and choose **Install app** (or use the install prompt).
- **iPhone/iPad:** open the site in Safari → **Share** → **Add to Home Screen**. The Admin Panel can be added separately while `/admin` is open.

The dashboard still needs an internet connection and the bot server online to connect WhatsApp or use admin controls. PWA installation does not create an Android APK or an iOS IPA.

### App downloads in WhatsApp

- `.apk whatsapp` searches for and sends an Android APK as before.
- `.apk ios instagram` returns an official Apple App Store search link for an iPhone/iPad app. iOS does not install Android APKs; App Store links are used instead of distributing unsigned IPA files.
