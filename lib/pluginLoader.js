'use strict';
/**
 * pluginLoader — auto-discovers custom commands.
 *
 * Put a .js file in ANY project folder (commands/, plugins/, your own folder, sub-folders…) and it is
 * picked up automatically — on the next message (no restart needed) and on every restart:
 *   • the command works          (main.js asks this loader before its built-in switch)
 *   • it shows in .menu / .help  (help.js merges registry.categories())
 *   • it shows in .settings and in the admin panel → Commands tab
 *
 * A file counts as a command when ONE of these is true:
 *   1. it lives in commands/ or plugins/ and is not one of the built-in files listed in CORE_FILES, or
 *   2. its first 1 KB contains the marker  @3x-command  (the admin "New Command" button adds it), or
 *   3. it sits in one of your own folders and exports an object with `name` + `run`.
 *
 * Supported export shapes:
 *   module.exports = async function (sock, chatId, message, ctx) {...}      // name = file name
 *   module.exports = { name:'hi', aliases:['hello'], category:'FUN', desc:'say hi',
 *                      ownerOnly:false, groupOnly:false, adminOnly:false, run: async (sock, chatId, message, ctx) => {} }
 *   module.exports = [ {...}, {...} ]                                         // several commands per file
 * A broken file (syntax error, crash on load) is skipped and reported — it can never take the bot down.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MARKER = '@3x-command';
const DISABLED_FILE = path.join(ROOT, 'data', 'disabledCommands.json');
const SKIP_DIRS = new Set(['node_modules', '.git', 'sessions', 'temp', 'data', 'public', 'assets', 'admin', 'lib']);
const MAX_DEPTH = 6;

// Built-in command files (wired into main.js's switch). Everything NOT listed here and placed in
// commands/ or plugins/ is treated as a custom command automatically.
const CORE_FILES = new Set([
    'commands/ai.js', 'commands/alive.js', 'commands/antilink.js', 'commands/antitag.js', 'commands/apk.js', 'commands/attp.js', 'commands/ban.js', 'commands/chatbot.js', 'commands/cleartmp.js', 'commands/compliment.js', 'commands/dare.js', 'commands/demote.js', 'commands/eightball.js', 'commands/emojimix.js', 'commands/facebook.js', 'commands/fact.js', 'commands/flirt.js', 'commands/gif.js', 'commands/github.js', 'commands/groupinfo.js', 'commands/hangman.js', 'commands/help.js', 'commands/igs.js', 'commands/imagine.js', 'commands/img_blur.js', 'commands/instagram.js', 'commands/insult.js', 'commands/joke.js', 'commands/kick.js', 'commands/lyrics.js', 'commands/meme.js', 'commands/misc.js', 'commands/mute.js', 'commands/news.js', 'commands/owner.js', 'commands/ping.js', 'commands/play.js', 'commands/promote.js', 'commands/quote.js', 'commands/removebg.js', 'commands/resetlink.js', 'commands/setpp.js', 'commands/settings.js', 'commands/shayari.js', 'commands/ship.js', 'commands/ship_pair.js', 'commands/simage.js', 'commands/simp.js', 'commands/song.js', 'commands/ss.js', 'commands/staff.js', 'commands/sticker.js', 'commands/stupid.js', 'commands/sudo.js', 'commands/tag.js', 'commands/tagall.js', 'commands/take.js', 'commands/tictactoe.js', 'commands/tiktok.js', 'commands/translate.js', 'commands/trivia.js', 'commands/truth.js', 'commands/tts.js', 'commands/viewonce.js', 'commands/warn.js', 'commands/ytdl.js', 
]);

const files = new Map();       // rel path → { sig, cmds:[], error }
let byName = new Map();        // name/alias → cmd
let conflicts = [];
let lastScan = 0;
let disabledCache = { mtime: -1, set: new Set() };

const rel = (full) => path.relative(ROOT, full).split(path.sep).join('/');

function readDisabled() {
    try {
        const st = fs.statSync(DISABLED_FILE);
        if (st.mtimeMs !== disabledCache.mtime) {
            const arr = JSON.parse(fs.readFileSync(DISABLED_FILE, 'utf8'));
            disabledCache = { mtime: st.mtimeMs, set: new Set(Array.isArray(arr) ? arr : []) };
        }
    } catch (e) { disabledCache = { mtime: -1, set: new Set() }; }
    return disabledCache.set;
}
function setDisabled(name, off) {
    const set = new Set(readDisabled());
    const n = String(name).toLowerCase();
    if (off) set.add(n); else set.delete(n);
    fs.mkdirSync(path.dirname(DISABLED_FILE), { recursive: true });
    fs.writeFileSync(DISABLED_FILE, JSON.stringify([...set], null, 2));
    disabledCache.mtime = -1;
}

function headHasMarker(full) {
    let fd;
    try {
        fd = fs.openSync(full, 'r');
        const buf = Buffer.alloc(1024);
        const n = fs.readSync(fd, buf, 0, 1024, 0);
        return buf.slice(0, n).toString('utf8').includes(MARKER);
    } catch (e) { return false; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch (e) {} }
}

// Is a folder one the loader scans? (used by the admin panel before creating a command there)
function isScannedDir(relDir) {
    const first = String(relDir || '').replace(/\\/g, '/').split('/').filter(Boolean)[0];
    if (!first) return true;
    return !SKIP_DIRS.has(first) && !first.startsWith('.');
}

function discover() {
    const found = [];
    const walk = (dir, depth) => {
        if (depth > MAX_DEPTH) return;
        let names;
        try { names = fs.readdirSync(dir); } catch (e) { return; }
        for (const name of names) {
            if (name.startsWith('.')) continue;
            const full = path.join(dir, name);
            let st;
            try { st = fs.lstatSync(full); } catch (e) { continue; }
            if (st.isSymbolicLink()) continue;
            if (st.isDirectory()) {
                if (depth === 0 && SKIP_DIRS.has(name)) continue;
                walk(full, depth + 1);
                continue;
            }
            if (!name.endsWith('.js') || st.size > 2 * 1024 * 1024) continue;
            const r = rel(full);
            if (CORE_FILES.has(r)) continue;
            const inFolder = r.startsWith('commands/') || r.startsWith('plugins/');
            const sig = st.mtimeMs + ':' + st.size;
            if (inFolder || headHasMarker(full)) found.push({ full, rel: r, sig });
            // Your own folders (mytools/, extra/ …): every .js is checked, but only files that clearly declare a
            // command (object with name + run) are registered — helper files are silently ignored.
            else if (depth > 0) found.push({ full, rel: r, sig, strict: true });
        }
    };
    walk(ROOT, 0);
    return found;
}

const asList = (v) => (Array.isArray(v) ? v : v ? [v] : []);
const cleanName = (n) => String(n || '').trim().replace(/^[.!\/#]+/, '').toLowerCase();

function normalize(exp, fileRel, strict) {
    if (exp && exp.default && (typeof exp.default === 'function' || typeof exp.default === 'object')) exp = exp.default;
    const base = path.basename(fileRel, '.js');
    let defs = [];
    if (typeof exp === 'function') defs = strict ? [] : [{ name: base, run: exp }];
    else if (Array.isArray(exp)) defs = exp;
    else if (exp && Array.isArray(exp.commands)) defs = exp.commands;
    else if (exp && typeof exp === 'object') defs = [exp];

    const out = [];
    for (const d of defs) {
        const run = typeof d === 'function' ? d : (d?.run || d?.handler || d?.execute || d?.exec || d?.code);
        if (typeof run !== 'function') continue;
        const meta = typeof d === 'function' ? { name: base } : d;
        if (strict && !(meta.name || meta.command || meta.cmd || meta.pattern)) continue;
        const names = [...asList(meta.name), ...asList(meta.command), ...asList(meta.cmd), ...asList(meta.pattern)].map(cleanName).filter(Boolean);
        if (!names.length) names.push(cleanName(base));
        const aliases = [...names.slice(1), ...asList(meta.aliases), ...asList(meta.alias)].map(cleanName).filter(Boolean);
        out.push({
            name: names[0],
            aliases: [...new Set(aliases)].filter(a => a !== names[0]),
            category: String(meta.category || meta.type || 'CUSTOM').trim().toUpperCase() || 'CUSTOM',
            icon: meta.icon || '✨',
            desc: String(meta.desc || meta.description || '').trim(),
            usage: meta.usage || '',
            hidden: !!meta.hidden,
            ownerOnly: !!meta.ownerOnly || !!meta.owner,
            sudoOnly: !!meta.sudoOnly,
            groupOnly: !!meta.groupOnly || !!meta.group,
            privateOnly: !!meta.privateOnly,
            adminOnly: !!meta.adminOnly || !!meta.admin,
            botAdmin: !!meta.botAdmin,
            file: fileRel,
            run,
        });
    }
    return out;
}

function loadFile(f) {
    try { delete require.cache[require.resolve(f.full)]; } catch (e) {}
    try {
        const cmds = normalize(require(f.full), f.rel, !!f.strict);
        if (!cmds.length && f.strict) return { sig: f.sig, cmds: [], error: null };   // just a helper file — not a command
        if (!cmds.length) return { sig: f.sig, cmds: [], error: 'File load ho gayi, par usme koi chalne wala "run" function nahi mila.' };
        return { sig: f.sig, cmds, error: null };
    } catch (e) {
        const where = (String(e.stack || '').match(/:(\d+)(?::\d+)?\n/) || [])[1];
        return { sig: f.sig, cmds: [], error: (e.name || 'Error') + ': ' + e.message + (where ? ' (line ' + where + ')' : '') };
    }
}

function rebuild() {
    const map = new Map();
    conflicts = [];
    for (const [fileRel, entry] of [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        for (const cmd of entry.cmds) {
            for (const n of [cmd.name, ...cmd.aliases]) {
                if (map.has(n) && map.get(n) !== cmd) { conflicts.push(`"${n}" (${fileRel}) pehle se ${map.get(n).file} mein hai`); continue; }
                map.set(n, cmd);
            }
        }
    }
    byName = map;
}

// Re-scan the project. Cheap (a directory walk + stat), throttled to once per 2 s unless forced.
function refresh(force = false) {
    const now = Date.now();
    if (!force && now - lastScan < 2000) return;
    lastScan = now;
    let changed = false;
    const found = discover();
    const seen = new Set();
    for (const f of found) {
        seen.add(f.rel);
        const old = files.get(f.rel);
        if (!force && old && old.sig === f.sig) continue;
        const entry = loadFile(f);
        files.set(f.rel, entry);
        changed = true;
        if (entry.error) console.error(`[Plugins] ${f.rel} load nahi hui — ${entry.error}`);
        else if (entry.cmds.length) console.log(`[Plugins] Loaded ${f.rel} → ${entry.cmds.map(c => '.' + c.name).join(', ')}`);
    }
    for (const key of [...files.keys()]) {
        if (!seen.has(key)) {
            try { delete require.cache[require.resolve(path.join(ROOT, key))]; } catch (e) {}
            files.delete(key); changed = true;
            console.log(`[Plugins] Removed ${key}`);
        }
    }
    if (changed || force) rebuild();
}
const reload = () => { refresh(true); return status(); };          // re-require every custom file
const rescan = () => { lastScan = 0; refresh(false); return status(); }; // pick up added / changed / removed files only

function find(word) {
    refresh();
    return byName.get(cleanName(word)) || null;
}

function list() {
    refresh();
    const dis = readDisabled();
    const seen = new Set();
    const out = [];
    for (const cmd of byName.values()) {
        if (seen.has(cmd)) continue;
        seen.add(cmd);
        out.push(Object.assign(Object.create(null), cmd, { disabled: dis.has(cmd.name) }));
    }
    return out.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

// For the menu: [{ icon, name, cmds:[[name, note]] }]  — only enabled, non-hidden commands
function categories() {
    const cats = new Map();
    for (const c of list()) {
        if (c.disabled || c.hidden) continue;
        if (!cats.has(c.category)) cats.set(c.category, { icon: c.icon, name: c.category, cmds: [] });
        cats.get(c.category).cmds.push(c.desc ? [c.name, c.desc.slice(0, 40)] : [c.name]);
    }
    return [...cats.values()];
}

function status() {
    refresh();
    return {
        commands: list().map(({ run, ...rest }) => rest),
        errors: [...files.entries()].filter(([, e]) => e.error).map(([file, e]) => ({ file, error: e.error })),
        conflicts: conflicts.slice(),
    };
}

// Run a command with permission checks. Returns true if a custom command handled the message.
async function execute(word, env) {
    const cmd = find(word);
    if (!cmd) return false;
    const { sock, chatId, message, rawText, isGroup, isSenderAdmin, isBotAdmin, senderIsOwner, senderIsSudoUser } = env;
    const say = (text) => sock.sendMessage(chatId, { text }, { quoted: message });
    if (readDisabled().has(cmd.name)) { await say('⛔ Ye command abhi band (disabled) hai.'); return true; }
    if (cmd.ownerOnly && !senderIsOwner) { await say('Owner only command.'); return true; }
    if (cmd.sudoOnly && !senderIsSudoUser) { await say('Sirf owner / sudo ke liye.'); return true; }
    if (cmd.groupOnly && !isGroup) { await say('Ye command sirf group mein chalti hai.'); return true; }
    if (cmd.privateOnly && isGroup) { await say('Ye command sirf private chat mein chalti hai.'); return true; }
    if (cmd.adminOnly && isGroup && !isSenderAdmin && !senderIsOwner) { await say('Admins only.'); return true; }
    if (cmd.botAdmin && isGroup && !isBotAdmin) { await say('Pehle bot ko group admin banayein.'); return true; }
    const text = String(rawText || '').trim().split(/\s+/).slice(1).join(' ');
    const ctx = Object.assign({}, env, {
        command: cmd.name, text, args: text ? text.split(/\s+/) : [],
        prefix: require('../settings').prefix, reply: say,
    });
    await cmd.run(sock, chatId, message, ctx);
    return true;
}

module.exports = { refresh, reload, rescan, find, list, categories, status, execute, setDisabled, isScannedDir, MARKER, CORE_FILES };
