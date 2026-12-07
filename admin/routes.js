'use strict';
/**
 * Admin panel API — login, file manager (list/read/write/create/delete),
 * connected-users list, and a safe self-restart so that editing a file
 * here takes effect immediately, with no GitHub push / Railway redeploy
 * needed.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const express = require('express');
const auth = require('./auth');
const config = require('../config');
const plugins = require('../lib/pluginLoader');
const { streamUpload } = require('../lib/uploader');
const channelManager = require('../lib/channelManager');

const ROOT = path.join(__dirname, '..');

// Folders/files the editor will not touch — these hold live WhatsApp
// session credentials or secrets; editing or deleting them by hand would
// log every connected user out or expose the admin password hash.
const PROTECTED = ['node_modules', '.git', 'sessions', 'data/admin.json', 'data/channelSettings.json', 'data/channelConsent.json', 'data/channelReactionState.json', 'temp'];

function isProtected(relPath) {
    const norm = path.posix.normalize(String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '')).replace(/^\.\//, '');
    return PROTECTED.some(p => norm === p || norm.startsWith(p + '/'));
}

// Resolve a relative path inside the project. Rejects "..", absolute paths and sibling-folder tricks.
function safeResolve(relPath) {
    const target = path.resolve(ROOT, String(relPath || '.'));
    const rel = path.relative(ROOT, target);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Invalid path');
    return target;
}

// Refuse to save a .js / .json file that would not even parse — one typo must never brick the bot.
function validateContent(relPath, text) {
    const p = String(relPath).toLowerCase();
    if (p.endsWith('.js')) {
        try { new vm.Script(String(text).replace(/^#!.*/, ''), { filename: relPath }); }
        catch (e) {
            const line = (String(e.stack || '').match(/:(\d+)\n/) || [])[1];
            return `Syntax error${line ? ' (line ' + line + ')' : ''}: ${e.message}`;
        }
    } else if (p.endsWith('.json') && String(text).trim()) {
        try { JSON.parse(text); } catch (e) { return 'JSON galat hai: ' + e.message; }
    }
    return null;
}

function listTree(dir, base = '') {
    const entries = [];
    for (const name of fs.readdirSync(dir).sort()) {
        if (name === 'node_modules' || name === '.git') continue;
        const rel = base ? `${base}/${name}` : name;
        const full = path.join(dir, name);
        let stat;
        try { stat = fs.statSync(full); } catch (e) { continue; }
        if (stat.isDirectory()) {
            const prot = isProtected(rel);
            entries.push({ name, path: rel, type: 'dir', protected: prot, children: prot ? [] : listTree(full, rel) });
        } else {
            entries.push({ name, path: rel, type: 'file', protected: isProtected(rel), size: stat.size });
        }
    }
    return entries;
}

function cookieToken(req) {
    const raw = req.headers.cookie || '';
    const m = raw.match(/(?:^|;\s*)admin_token=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : null;
}

function requireAuth(req, res, next) {
    const token = cookieToken(req);
    if (!token || !auth.verifyToken(token)) return res.status(401).json({ error: 'Not logged in' });
    next();
}

// After any file change: re-scan custom commands right away so the menu / .settings / panel update instantly.
function isCommandFile(relPath) {
    try { return plugins.status().commands.some(c => c.file === String(relPath).replace(/\\/g, '/')); } catch (e) { return false; }
}
function afterChange() {
    try { const st = plugins.rescan(); return { commands: st.commands.length, commandErrors: st.errors }; }
    catch (e) { return { commands: 0, commandErrors: [{ file: '?', error: e.message }] }; }
}

function createAdminRouter({ getSessionDetails, restartBot, getRuntimeLogs = () => [], getActiveSessionEntries = () => [] }) {
    const router = express.Router();
    // Base64 adds roughly 33%; allow the configured 50 MB file size plus
    // transport overhead for uploads selected from a phone gallery.
    router.use(express.json({ limit: '70mb' }));

    // --- Auth ---
    router.post('/login', (req, res) => {
        const { email, password } = req.body || {};
        if (!auth.checkLogin(email, password)) return res.status(401).json({ error: 'Email ya password galat hai.' });
        const token = auth.createToken(email);
        res.setHeader('Set-Cookie', `admin_token=${encodeURIComponent(token)}; HttpOnly; Path=/; Max-Age=43200; SameSite=Lax`);
        res.json({ ok: true });
    });
    router.post('/logout', (req, res) => {
        res.setHeader('Set-Cookie', 'admin_token=; HttpOnly; Path=/; Max-Age=0');
        res.json({ ok: true });
    });
    router.get('/me', requireAuth, (req, res) => res.json({ ok: true }));
    router.post('/change-password', requireAuth, (req, res) => {
        const { newPassword } = req.body || {};
        if (!newPassword || newPassword.length < 6) return res.status(400).json({ error: 'Password kam se kam 6 characters ka ho.' });
        auth.changePassword(newPassword);
        res.json({ ok: true });
    });

    // --- WhatsApp channel settings ---
    router.get('/channel-settings', requireAuth, (req, res) => {
        res.json({ settings: channelManager.getAdminSettings() });
    });
    router.post('/channel-settings', requireAuth, (req, res) => {
        let value;
        try { value = channelManager.saveAdminSettings(req.body || {}); }
        catch (e) { return res.status(400).json({ error: e.message }); }
        res.json({ ok: true, settings: value });
        // Apply newly added/replaced channels to live sessions in the background.
        // followConfiguredChannels enforces each session's own opt-in.
        setImmediate(async () => {
            for (const [sessionId, session] of getActiveSessionEntries()) {
                try { await channelManager.followConfiguredChannels(session.sock, sessionId); }
                catch (e) { console.warn(`[Channel] Admin settings apply failed for ${sessionId}: ${e.message}`); }
            }
        });
    });

    // --- Connected users ---
    router.get('/users', requireAuth, (req, res) => {
        res.json({ users: getSessionDetails() });
    });
    router.get('/logs', requireAuth, (req, res) => {
        res.json({ logs: getRuntimeLogs() });
    });

    // --- File manager ---
    router.get('/files', requireAuth, (req, res) => {
        res.json({ tree: listTree(ROOT) });
    });
    router.get('/file', requireAuth, (req, res) => {
        try {
            const full = safeResolve(req.query.path);
            if (isProtected(req.query.path)) return res.status(403).json({ error: 'Ye file panel se nahi khulti (session/security file hai).' });
            if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) return res.status(404).json({ error: 'File nahi mili.' });
            const size = fs.statSync(full).size;
            if (size > 2 * 1024 * 1024) return res.status(413).json({ error: `Ye file badi hai (${(size / 1048576).toFixed(1)} MB) — editor mein nahi khulti. Download button use karein.` });
            const buf = fs.readFileSync(full);
            if (buf.includes(0)) return res.status(415).json({ error: 'Ye binary file hai (image/zip/apk…) — editor mein nahi khulti. Download button use karein.' });
            res.json({ content: buf.toString('utf8') });
        } catch (e) { res.status(400).json({ error: e.message }); }
    });
    // Download any (non-protected) file, streamed — works for multi-GB files too.
    router.get('/download', requireAuth, (req, res) => {
        try {
            if (isProtected(req.query.path)) return res.status(403).json({ error: 'Protected file.' });
            const full = safeResolve(req.query.path);
            if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) return res.status(404).json({ error: 'File nahi mili.' });
            res.download(full, path.basename(full));
        } catch (e) { res.status(400).json({ error: e.message }); }
    });
    router.post('/file', requireAuth, (req, res) => {
        try {
            const { path: relPath, content, autoRestart, force } = req.body || {};
            if (!relPath) return res.status(400).json({ error: 'Path do.' });
            if (isProtected(relPath)) return res.status(403).json({ error: 'Ye file panel se edit nahi hoti (session/security file hai).' });
            const bad = force ? null : validateContent(relPath, content ?? '');
            if (bad && String(content || '').trim()) return res.status(422).json({ error: `Save nahi hua — ${bad}\n(Pehle error theek karein, warna bot kharab ho sakta hai.)` });
            const full = safeResolve(relPath);
            if (fs.existsSync(full) && fs.statSync(full).isDirectory()) return res.status(400).json({ error: 'Is path par folder hai.' });
            fs.mkdirSync(path.dirname(full), { recursive: true });
            fs.writeFileSync(full, content ?? '');
            try { delete require.cache[require.resolve(full)]; } catch (e) {}
            const reg = afterChange();
            const isCommand = isCommandFile(relPath);
            res.json({ ok: true, isCommand, ...reg });
            // a custom command file is already live (auto-loaded) — a restart is only for core files, or when forced with Run
            if (autoRestart === 'force' || (autoRestart !== false && !isCommand)) setTimeout(() => Promise.resolve(restartBot()).catch(err => console.error('[Admin] Restart failed:', err.message)), 300);
        } catch (e) { res.status(400).json({ error: e.message }); }
    });
    router.post('/folder', requireAuth, (req, res) => {
        try {
            const relPath = String(req.body?.path || '').trim();
            if (!relPath) return res.status(400).json({ error: 'Folder path do.' });
            if (isProtected(relPath)) return res.status(403).json({ error: 'Ye folder protected hai.' });
            const full = safeResolve(relPath);
            if (fs.existsSync(full)) return res.status(400).json({ error: 'Folder / file is naam se pehle se hai.' });
            fs.mkdirSync(full, { recursive: true });
            res.json({ ok: true });
        } catch (e) { res.status(400).json({ error: e.message }); }
    });

    router.delete('/file', requireAuth, (req, res) => {
        try {
            const relPath = req.query.path;
            if (isProtected(relPath)) return res.status(403).json({ error: 'Ye file delete nahi ho sakti.' });
            const full = safeResolve(relPath);
            if (full === ROOT) return res.status(400).json({ error: 'Poora project delete nahi ho sakta.' });
            fs.rmSync(full, { recursive: true, force: true });
            res.json({ ok: true, ...afterChange() });
        } catch (e) { res.status(400).json({ error: e.message }); }
    });

    // --- Search file contents: find which file an error message is in ---
    router.get('/search', requireAuth, (req, res) => {
        const q = String(req.query.q || '').trim();
        if (!q) return res.json({ matches: [] });
        const matches = [];
        const walk = (dir, base = '') => {
            for (const name of fs.readdirSync(dir)) {
                if (name === 'node_modules' || name === '.git') continue;
                const rel = base ? `${base}/${name}` : name;
                if (isProtected(rel)) continue;
                const full = path.join(dir, name);
                const stat = fs.statSync(full);
                if (stat.isDirectory()) { walk(full, rel); continue; }
                if (stat.size > 2 * 1024 * 1024) continue; // skip big/binary files
                let text;
                try { text = fs.readFileSync(full, 'utf8'); } catch (e) { continue; }
                if (text.includes('\0')) continue; // binary
                text.split('\n').forEach((line, i) => {
                    if (line.toLowerCase().includes(q.toLowerCase())) {
                        matches.push({ path: rel, line: i + 1, text: line.trim().slice(0, 200) });
                    }
                });
            }
        };
        try { walk(ROOT); } catch (e) {}
        res.json({ matches: matches.slice(0, 200) });
    });

    // --- Upload (small files, base64 in JSON — kept for compatibility) ---
    router.post('/upload', requireAuth, (req, res) => {
        try {
            const { path: relPath, contentBase64, autoRestart } = req.body || {};
            if (!relPath || contentBase64 === undefined) return res.status(400).json({ error: 'Path aur file content do.' });
            if (isProtected(relPath)) return res.status(403).json({ error: 'Ye file panel se badli nahi ja sakti.' });
            const full = safeResolve(relPath);
            const data = Buffer.from(contentBase64, 'base64');
            const bad = validateContent(relPath, data.toString('utf8'));
            if (bad) return res.status(422).json({ error: `Upload nahi hua — ${bad}` });
            fs.mkdirSync(path.dirname(full), { recursive: true });
            fs.writeFileSync(full, data);
            try { delete require.cache[require.resolve(full)]; } catch (e) {}
            res.json({ ok: true, isCommand: isCommandFile(relPath), ...afterChange() });
            if (autoRestart !== false && !isCommandFile(relPath)) setTimeout(() => Promise.resolve(restartBot()).catch(err => console.error('[Admin] Restart failed:', err.message)), 300);
        } catch (e) { res.status(400).json({ error: e.message }); }
    });

    // --- Upload (any size, streamed to disk): PUT /upload-stream?path=<folder/name>&autoRestart=0|1 ---
    // The browser sends the raw file as the body. Limit = config.MAX_UPLOAD_BYTES (5 GB default).
    // The path is exactly where the file lands: inside a folder → stays in that folder, at root → stays at root.
    router.put('/upload-stream', requireAuth, async (req, res) => {
        let relPath = '';
        try {
            relPath = String(req.query.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
            if (!relPath || relPath.endsWith('/')) return res.status(400).json({ error: 'File ka path do.' });
            if (isProtected(relPath)) return res.status(403).json({ error: 'Ye jagah protected hai.' });
            const full = safeResolve(relPath);
            const result = await streamUpload(req, res, full, config.MAX_UPLOAD_BYTES);
            if (!result) return;
            try { delete require.cache[require.resolve(full)]; } catch (e) {}
            // A broken .js file never crashes the bot (the loader skips it and reports it) — tell the admin right away.
            let warning = null;
            if (/\.js$/i.test(relPath) && result.bytes < 2 * 1024 * 1024) {
                warning = validateContent(relPath, fs.readFileSync(full, 'utf8'));
                if (warning) console.warn(`[Admin] ${relPath} uploaded with an error: ${warning}`);
            }
            const reg = afterChange();
            res.json({ ok: true, path: relPath, bytes: result.bytes, warning, isCommand: isCommandFile(relPath), ...reg });
            if (req.query.autoRestart === '1') setTimeout(() => Promise.resolve(restartBot()).catch(err => console.error('[Admin] Restart failed:', err.message)), 300);
        } catch (e) { if (!res.headersSent) res.status(400).json({ error: e.message }); }
    });

    // --- Custom commands: list, create, enable/disable, reload ---
    router.get('/commands', requireAuth, (req, res) => res.json(plugins.status()));
    router.post('/commands/reload', requireAuth, (req, res) => res.json({ ok: true, ...plugins.reload() }));
    router.post('/commands/toggle', requireAuth, (req, res) => {
        const { name, disabled } = req.body || {};
        if (!name) return res.status(400).json({ error: 'Command ka naam do.' });
        plugins.setDisabled(name, !!disabled);
        res.json({ ok: true });
    });
    router.post('/commands/new', requireAuth, (req, res) => {
        try {
            const b = req.body || {};
            const name = String(b.name || '').trim().replace(/^[.!\/#]+/, '').toLowerCase();
            if (!/^[a-z0-9_-]{1,32}$/.test(name)) return res.status(400).json({ error: 'Naam sirf a-z, 0-9, _ aur - ka ho (max 32).' });
            if (plugins.find(name)) return res.status(400).json({ error: `".${name}" naam ki command pehle se maujood hai.` });
            let folder = String(b.folder || 'plugins').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '') || 'plugins';
            if (isProtected(folder)) return res.status(403).json({ error: 'Ye folder protected hai.' });
            if (!plugins.isScannedDir(folder)) return res.status(400).json({ error: `"${folder}" folder ke andar commands scan nahi hote. commands/, plugins/ ya apna naya folder use karein.` });
            const rel = `${folder}/${name}.js`;
            const full = safeResolve(rel);
            if (fs.existsSync(full)) return res.status(400).json({ error: `${rel} pehle se hai.` });
            const q = (v) => JSON.stringify(String(v || ''));
            const code = `/* ${plugins.MARKER} — ye marker rehne dein: isse bot is file ko command ke roop mein pehchanta hai */
module.exports = {
    name: ${q(name)},
    aliases: [],                       // dusre naam, jaise ['hi', 'hey']
    category: ${q((b.category || 'CUSTOM').toUpperCase())},               // menu mein is section ke andar dikhegi
    desc: ${q(b.desc || 'Meri nayi command')},
    ownerOnly: ${b.ownerOnly ? 'true' : 'false'},
    groupOnly: ${b.groupOnly ? 'true' : 'false'},
    adminOnly: false,

    // sock = WhatsApp connection, chatId = chat, message = aaya hua message
    // ctx.text = command ke baad ka text, ctx.args = uske shabd, ctx.reply('..') = jawab bhejna
    async run(sock, chatId, message, ctx) {
        await ctx.reply('✅ .${name} chal gayi! ' + (ctx.text || ''));
    },
};
`;
            fs.mkdirSync(path.dirname(full), { recursive: true });
            fs.writeFileSync(full, code);
            const reg = afterChange();
            res.json({ ok: true, path: rel, ...reg });
        } catch (e) { res.status(400).json({ error: e.message }); }
    });

    // --- Manual restart ---
    router.post('/restart', requireAuth, async (req, res) => {
        try {
            const result = await restartBot();
            res.json({ ok: true, message: 'Sessions restored.', ...result });
        } catch (e) { res.status(500).json({ error: e.message }); }
    });

    return router;
}

module.exports = { createAdminRouter, requireAuth };
