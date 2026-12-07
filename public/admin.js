document.getElementById('saveBtn').addEventListener('click', async () => {
    if (!selectedPath) return;
    const content = document.getElementById('editor').value;
    const autoRestart = document.getElementById('autoRestart').checked;
    try {
        const r = await api('/file', { method: 'POST', body: JSON.stringify({ path: selectedPath, content, autoRestart }) });
        dirty = false;
        if (r.isCommand) setMsg('✅ Save ho gaya — command khud load ho gayi (menu mein aa gayi, restart ki zaroorat nahi).');
        else setMsg(autoRestart ? '✅ Save ho gaya — bot restart ho raha hai...' : '✅ Save ho gaya.');
        reportCommandErrors(r);
    } catch (e) { setMsg(e.message, true); }
});
function reportCommandErrors(r) {
    if (r && r.commandErrors && r.commandErrors.length) alert('⚠️ Ye command file load nahi hui:\n\n' + r.commandErrors.map(x => x.file + '\n' + x.error).join('\n\n'));
}

'use strict';
const api = (path, opts = {}) => fetch('/admin/api' + path, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...opts })
    .then(async r => { const data = await r.json().catch(() => ({})); if (!r.ok) { const err = new Error(data.error || 'Request failed'); err.status = r.status; throw err; } return data; });

const loginView = document.getElementById('loginView');
const panelView = document.getElementById('panelView');
let selectedPath = null;
let dirty = false;

async function checkSession() {
    try { await api('/me'); show(panelView); loadFiles(); loadUsers(); loadChannelSettings(); }
    catch (e) { show(loginView); }
}
function show(el) { loginView.style.display = el === loginView ? 'flex' : 'none'; panelView.style.display = el === panelView ? 'block' : 'none'; }

document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    try {
        await api('/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        show(panelView); loadFiles(); loadUsers(); loadChannelSettings();
    } catch (err) { document.getElementById('loginError').textContent = err.message; }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
    await api('/logout', { method: 'POST' }); show(loginView);
});

// --- Tabs ---
document.querySelectorAll('.tab').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    if (btn.dataset.tab === 'users') loadUsers();
    if (btn.dataset.tab === 'logs') loadLogs();
    if (btn.dataset.tab === 'commands') loadCommands();
    if (btn.dataset.tab === 'settings') loadChannelSettings();
}));

// --- Restart ---
document.getElementById('restartBtn').addEventListener('click', async () => {
    if (!confirm('Bot ko abhi restart karna hai? Sab WhatsApp sessions khud-ba-khud wapas connect ho jayenge.')) return;
    try {
        const result = await api('/restart', { method: 'POST' });
        alert(result.ok === false ? '⚠️ ' + result.message : `✅ Restart ho gaya. Sessions restored: ${result.count || 0}`);
    } catch (e) { alert('❌ ' + e.message); }
    loadUsers();
});

// --- File explorer: shows ONLY the contents of the folder you are in ---
let fullTree = [];
let currentDir = '';
function findDir(nodes, dir) {
    if (!dir) return nodes;
    let list = nodes;
    for (const part of dir.split('/')) {
        const hit = list.find(n => n.type === 'dir' && n.name === part);
        if (!hit) return [];
        list = hit.children;
    }
    return list;
}
async function loadFiles() {
    const { tree } = await api('/files');
    fullTree = tree;
    if (findDir(fullTree, currentDir).length === 0 && currentDir) currentDir = '';
    renderExplorer();
}
function renderExplorer() {
    const crumbs = document.getElementById('crumbs');
    const parts = currentDir ? currentDir.split('/') : [];
    crumbs.innerHTML = '';
    const mk = (label, dir) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'crumb'; b.textContent = label; b.onclick = () => { currentDir = dir; renderExplorer(); }; crumbs.appendChild(b); };
    mk('🏠 root', '');
    parts.forEach((p, i) => { crumbs.appendChild(document.createTextNode(' / ')); mk(p, parts.slice(0, i + 1).join('/')); });

    document.getElementById('uploadTarget').textContent = currentDir ? '/' + currentDir + '/' : '/ (root)';
    const container = document.getElementById('tree');
    container.innerHTML = '';
    if (currentDir) {
        const up = document.createElement('div');
        up.className = 'node dir'; up.textContent = '⬆️ .. (peeche)';
        up.onclick = () => { currentDir = parts.slice(0, -1).join('/'); renderExplorer(); };
        container.appendChild(up);
    }
    const items = findDir(fullTree, currentDir).slice().sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
    if (!items.length) container.insertAdjacentHTML('beforeend', '<div class="node">Folder khali hai.</div>');
    for (const n of items) {
        const row = document.createElement('div');
        row.className = 'node ' + n.type + (n.protected ? ' protected' : '') + (n.path === selectedPath ? ' selected' : '');
        row.dataset.path = n.path;
        row.textContent = (n.type === 'dir' ? '📁 ' : '📄 ') + n.name;
        row.onclick = n.type === 'dir' ? () => { currentDir = n.path; renderExplorer(); } : () => openFile(n.path, n.protected);
        container.appendChild(row);
    }
}

async function openFile(p, isProtected) {
    if (dirty && !confirm('Is file mein bina-save changes hain. Chhod dein?')) return;
    document.querySelectorAll('.node').forEach(n => n.classList.remove('selected'));
    document.querySelectorAll(`.node[data-path="${CSS.escape(p)}"]`).forEach(n => n.classList.add('selected'));
    document.getElementById('currentFilePath').textContent = p;
    const editor = document.getElementById('editor');
    const saveBtn = document.getElementById('saveBtn');
    const deleteBtn = document.getElementById('deleteBtn');
    const uploadLabel = document.getElementById('uploadLabel');
    if (isProtected) {
        editor.value = '(Ye session/security file hai — panel se edit nahi hoti.)';
        editor.disabled = true; saveBtn.disabled = true; deleteBtn.disabled = true;
        uploadLabel.style.display = 'none';
        selectedPath = null; setTools(false); document.getElementById('downloadBtn').disabled = true;
        return;
    }
    try {
        const { content } = await api('/file?path=' + encodeURIComponent(p));
        editor.disabled = false; editor.value = content; selectedPath = p; dirty = false;
        saveBtn.disabled = false; deleteBtn.disabled = false; uploadLabel.style.display = 'inline-flex'; setTools(true);
        document.getElementById('downloadBtn').disabled = false;
        const slash = p.lastIndexOf('/'); if (slash >= 0 && currentDir !== p.slice(0, slash)) { currentDir = p.slice(0, slash); }
        renderExplorer();
        setMsg('');
    } catch (e) {
        if (e.status === 413 || e.status === 415) {
            // binary / very large file: cannot be edited as text, but can be downloaded, replaced or deleted
            editor.value = '(' + e.message + ')'; editor.disabled = true; saveBtn.disabled = true; setTools(false);
            selectedPath = p; dirty = false; deleteBtn.disabled = false; uploadLabel.style.display = 'inline-flex';
            document.getElementById('downloadBtn').disabled = false; setMsg('');
        } else setMsg(e.message, true);
    }
}
document.getElementById('editor').addEventListener('input', () => { dirty = true; });

document.getElementById('saveBtn').addEventListener('click', async () => {
    if (!selectedPath) return;
    const content = document.getElementById('editor').value;
    const autoRestart = document.getElementById('autoRestart').checked;
    try {
        await api('/file', { method: 'POST', body: JSON.stringify({ path: selectedPath, content, autoRestart }) });
        dirty = false;
        setMsg(autoRestart ? '✅ Save ho gaya — bot restart ho raha hai...' : '✅ Save ho gaya.');
    } catch (e) { setMsg(e.message, true); }
});

document.getElementById('deleteBtn').addEventListener('click', async () => {
    if (!selectedPath || !confirm(`${selectedPath} delete karna hai?`)) return;
    try {
        await api('/file?path=' + encodeURIComponent(selectedPath), { method: 'DELETE' });
        document.getElementById('editor').value = ''; selectedPath = null;
        document.getElementById('currentFilePath').textContent = 'Koi file chuniye';
        loadFiles();
    } catch (e) { setMsg(e.message, true); }
});

const inCurrent = (name) => { name = String(name || '').trim().replace(/^\/+/, ''); return currentDir ? currentDir + '/' + name : name; };

document.getElementById('newFileBtn').addEventListener('click', async () => {
    const n = prompt(`Nayi file ka naam (ye "${currentDir || 'root'}" folder mein banegi):`, 'newfile.js');
    if (!n) return;
    const p = inCurrent(n);
    try {
        await api('/file', { method: 'POST', body: JSON.stringify({ path: p, content: '', autoRestart: false }) });
        await loadFiles();
        openFile(p, false);
    } catch (e) { alert(e.message); }
});

document.getElementById('newFolderBtn').addEventListener('click', async () => {
    const n = prompt(`Naye folder ka naam (ye "${currentDir || 'root'}" ke andar banega):`);
    if (!n) return;
    try { await api('/folder', { method: 'POST', body: JSON.stringify({ path: inCurrent(n) }) }); await loadFiles(); }
    catch (e) { alert(e.message); }
});

// New command: creates a ready-to-edit file in the folder you are in (root → plugins/)
document.getElementById('newCmdBtn').addEventListener('click', async () => {
    const folder = currentDir || 'plugins';
    const name = prompt(`Nayi command ka naam (bina dot ke, jaise: hello)\nFile "${folder}" folder mein banegi.`);
    if (!name) return;
    const desc = prompt('Chhota description (menu mein dikhega):', '') || '';
    try {
        const r = await api('/commands/new', { method: 'POST', body: JSON.stringify({ name, desc, folder }) });
        await loadFiles(); await openFile(r.path, false);
        setMsg(`✅ .${name.replace(/^\./, '')} ban gayi — menu, .settings aur Commands tab mein aa gayi. Code badal kar Save dabayein.`);
        reportCommandErrors(r);
    } catch (e) { alert(e.message); }
});

function setMsg(text, isErr) {
    const el = document.getElementById('editorMsg');
    el.textContent = text; el.style.color = isErr ? 'var(--danger)' : 'var(--muted)';
}

// --- Search file contents (find which file an error belongs to) ---
async function runSearch() {
    const q = document.getElementById('searchInput').value.trim();
    const box = document.getElementById('searchResults');
    if (!q) { box.innerHTML = ''; return; }
    try {
        const { matches } = await api('/search?q=' + encodeURIComponent(q));
        box.innerHTML = matches.length
            ? matches.map(m => `<div class="result" data-path="${escapeHtml(m.path)}"><span class="f">${escapeHtml(m.path)}:${m.line}</span><br><span class="snip">${escapeHtml(m.text)}</span></div>`).join('')
            : '<div class="result">Kuch nahi mila.</div>';
        box.querySelectorAll('.result[data-path]').forEach(el => el.addEventListener('click', () => openFile(el.dataset.path, false)));
    } catch (e) { box.innerHTML = `<div class="result">${e.message}</div>`; }
}
document.getElementById('searchBtn').addEventListener('click', runSearch);
document.getElementById('searchInput').addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// --- Uploads: streamed straight to disk, any size (up to the server limit, 5 GB by default) ---
// A file goes into the folder you are currently looking at; at the root it stays at the root.
function putFile(file, relPath, onProgress) {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', '/admin/api/upload-stream?path=' + encodeURIComponent(relPath) + '&autoRestart=0');
        xhr.withCredentials = true;
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded); };
        xhr.onload = () => {
            let d = {}; try { d = JSON.parse(xhr.responseText); } catch (e) {}
            if (xhr.status >= 200 && xhr.status < 300) resolve(d);
            else reject(new Error(d.error || (xhr.status === 413 ? 'File server ki limit se badi hai.' : `Upload fail (${xhr.status})`)));
        };
        xhr.onerror = () => reject(new Error('Network error — upload toot gaya. Internet / server check karein.'));
        xhr.send(file);
    });
}
const fmtSize = (n) => n >= 1073741824 ? (n / 1073741824).toFixed(2) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function existsInTree(p) {
    const i = p.lastIndexOf('/');
    return findDir(fullTree, i < 0 ? '' : p.slice(0, i)).some(n => n.type === 'file' && n.name === p.slice(i + 1));
}

let uploading = false;
// items: [{ file, rel }]  — rel is the path inside the current folder (a plain name, or folder/sub/name)
async function uploadMany(items, { replacePath } = {}) {
    if (uploading) return alert('Pehle wala upload chal raha hai, ruk jaiye.');
    if (!items.length) return;
    const targets = items.map(it => replacePath || inCurrent(it.rel));
    const dupes = targets.filter(existsInTree);
    if (dupes.length && !replacePath && !confirm(`Ye file(s) pehle se hain, replace karni hain?\n\n${dupes.slice(0, 8).join('\n')}`)) return;

    uploading = true;
    const box = document.getElementById('uploadProgress'), bar = document.getElementById('uploadBar'), txt = document.getElementById('uploadText');
    box.style.display = 'block';
    const total = items.reduce((a, it) => a + it.file.size, 0) || 1;
    let doneBytes = 0, ok = 0, needRestart = false, lastResp = null;
    const failures = [];
    for (let i = 0; i < items.length; i++) {
        const { file } = items[i], target = targets[i];
        const show = (loaded) => {
            const pct = Math.min(100, Math.round(((doneBytes + loaded) / total) * 100));
            bar.style.width = pct + '%';
            txt.textContent = `${i + 1}/${items.length} • ${file.name} • ${fmtSize(doneBytes + loaded)} / ${fmtSize(total)} (${pct}%)`;
        };
        show(0);
        try {
            const r = await putFile(file, target, show);
            ok++; lastResp = r;
            if (/\.js$/i.test(target) && !r.isCommand) needRestart = true;
            if (r.warning) failures.push(`${target}: ${r.warning}`);
        } catch (e) { failures.push(`${target}: ${e.message}`); }
        doneBytes += file.size;
    }
    uploading = false;
    box.style.display = 'none'; bar.style.width = '0';
    await loadFiles();
    let msg = `✅ ${ok}/${items.length} file upload ho gayi → ${currentDir ? '/' + currentDir + '/' : 'root'}`;
    if (lastResp && lastResp.isCommand) msg += ' — command khud load ho gayi (menu mein aa gayi).';
    setMsg(msg, false);
    if (failures.length) alert('⚠️ Dhyan dein:\n\n' + failures.join('\n'));
    reportCommandErrors(lastResp);
    if (needRestart && document.getElementById('autoRestart').checked) {
        try { await api('/restart', { method: 'POST' }); setMsg(msg + ' Bot restart ho gaya.'); } catch (e) {}
    }
    if (replacePath) openFile(replacePath, false);
}

// "Replace" button — keeps the selected file's own path
document.getElementById('uploadInput').addEventListener('change', (e) => {
    const file = e.target.files[0]; e.target.value = '';
    if (file && selectedPath) uploadMany([{ file, rel: file.name }], { replacePath: selectedPath });
});
// "Upload" — one or many files, into the current folder
document.getElementById('uploadNewBtn').addEventListener('click', () => document.getElementById('uploadNewInput').click());
document.getElementById('uploadNewInput').addEventListener('change', (e) => {
    const items = [...e.target.files].map(file => ({ file, rel: file.name })); e.target.value = '';
    uploadMany(items);
});
// "Upload Folder" — keeps the folder structure, inside the current folder
document.getElementById('uploadFolderBtn').addEventListener('click', () => document.getElementById('uploadFolderInput').click());
document.getElementById('uploadFolderInput').addEventListener('change', (e) => {
    const items = [...e.target.files].map(file => ({ file, rel: file.webkitRelativePath || file.name })); e.target.value = '';
    uploadMany(items);
});
document.getElementById('downloadBtn').addEventListener('click', () => {
    if (selectedPath) window.location = '/admin/api/download?path=' + encodeURIComponent(selectedPath);
});

// --- Commands tab ---
async function loadCommands() {
    const body = document.querySelector('#cmdTable tbody');
    try {
        const st = await api('/commands');
        document.getElementById('cmdErrors').innerHTML =
            st.errors.map(e => `<div class="cmd-err">❌ <b>${escapeHtml(e.file)}</b> load nahi hui<br>${escapeHtml(e.error)}</div>`).join('') +
            st.conflicts.map(c => `<div class="cmd-err">⚠️ ${escapeHtml(c)}</div>`).join('');
        body.innerHTML = st.commands.map(c => `<tr>
            <td class="mono">.${escapeHtml(c.name)}${c.aliases.length ? '<br><small>' + c.aliases.map(a => '.' + escapeHtml(a)).join(' ') + '</small>' : ''}</td>
            <td>${escapeHtml(c.category)}${c.ownerOnly ? ' 👑' : ''}${c.groupOnly ? ' 👥' : ''}</td>
            <td>${escapeHtml(c.desc || '—')}</td>
            <td class="mono"><a href="#" data-open="${escapeHtml(c.file)}">${escapeHtml(c.file)}</a></td>
            <td><input type="checkbox" data-toggle="${escapeHtml(c.name)}" ${c.disabled ? '' : 'checked'} style="width:auto;margin:0"></td></tr>`).join('')
            || '<tr><td colspan="5">Abhi koi custom command nahi hai. Files tab → “⚡ New Command” dabayein, ya kisi bhi folder mein .js file upload karein.</td></tr>';
        body.querySelectorAll('[data-toggle]').forEach(cb => cb.addEventListener('change', async () => {
            try { await api('/commands/toggle', { method: 'POST', body: JSON.stringify({ name: cb.dataset.toggle, disabled: !cb.checked }) }); }
            catch (e) { alert(e.message); cb.checked = !cb.checked; }
        }));
        body.querySelectorAll('[data-open]').forEach(a => a.addEventListener('click', (ev) => {
            ev.preventDefault();
            document.querySelector('.tab[data-tab="files"]').click();
            openFile(a.dataset.open, false);
        }));
    } catch (e) { body.innerHTML = `<tr><td colspan="5">${escapeHtml(e.message)}</td></tr>`; }
}
document.getElementById('cmdReloadBtn').addEventListener('click', async () => {
    try { await api('/commands/reload', { method: 'POST' }); } catch (e) { alert(e.message); }
    loadCommands();
});

// --- Users ---
async function loadUsers() {
    const { users } = await api('/users');
    document.getElementById('userCount').textContent = `Total connected: ${users.length}`;
    const body = document.querySelector('#usersTable tbody');
    body.innerHTML = users.map((u, i) => `<tr><td>${i + 1}</td><td>${u.phone || '—'}</td><td>${u.status}</td><td>${u.connectedAt ? new Date(u.connectedAt).toLocaleString() : '—'}</td></tr>`).join('') || '<tr><td colspan="4">Koi bhi connected nahi hai.</td></tr>';
}

async function loadLogs() {
    try {
        const { logs } = await api('/logs');
        const el = document.getElementById('runtimeLogs');
        el.textContent = logs.map(x => x.line || x).join('\n') || 'No runtime logs yet.';
        el.scrollTop = el.scrollHeight;
    } catch (e) { document.getElementById('runtimeLogs').textContent = e.message; }
}
document.getElementById('refreshLogsBtn').addEventListener('click', loadLogs);

// --- WhatsApp channel settings ---
async function loadChannelSettings() {
    const msg = document.getElementById('channelMsg');
    try {
        const { settings } = await api('/channel-settings');
        document.getElementById('channelAutoFollow').checked = !!settings.autoFollow;
        document.getElementById('channelAutoReact').checked = !!settings.autoReact;
        document.getElementById('channelReaction').value = settings.reaction || '❤️';
        [0, 1].forEach(i => {
            const item = settings.channels?.[i] || {};
            document.getElementById(`channel${i + 1}Enabled`).checked = !!item.enabled;
            document.getElementById(`channel${i + 1}Label`).value = item.label || (i === 0 ? 'Primary' : 'Backup');
            document.getElementById(`channel${i + 1}Url`).value = item.url || '';
        });
        msg.textContent = '';
    } catch (e) { msg.textContent = e.message; msg.style.color = 'var(--danger)'; }
}
document.getElementById('channelForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('channelMsg');
    const channels = [1, 2].map(i => ({
        label: document.getElementById(`channel${i}Label`).value,
        url: document.getElementById(`channel${i}Url`).value,
        enabled: document.getElementById(`channel${i}Enabled`).checked,
    }));
    const payload = {
        autoFollow: document.getElementById('channelAutoFollow').checked,
        autoReact: document.getElementById('channelAutoReact').checked,
        reaction: document.getElementById('channelReaction').value,
        channels,
    };
    try {
        const result = await api('/channel-settings', { method: 'POST', body: JSON.stringify(payload) });
        msg.textContent = '✅ Settings save ho gayi. Opted-in connected accounts par naye follows background mein apply ho rahe hain.';
        msg.style.color = 'var(--muted)';
        [0, 1].forEach(i => { document.getElementById(`channel${i + 1}Url`).value = result.settings.channels[i].url; });
    } catch (err) { msg.textContent = err.message; msg.style.color = 'var(--danger)'; }
});

// --- Change password ---
document.getElementById('pwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const newPassword = document.getElementById('newPassword').value;
    try {
        await api('/change-password', { method: 'POST', body: JSON.stringify({ newPassword }) });
        document.getElementById('pwMsg').textContent = '✅ Password badal diya gaya.';
        document.getElementById('pwMsg').style.color = 'var(--muted)';
        e.target.reset();
    } catch (err) { document.getElementById('pwMsg').textContent = err.message; document.getElementById('pwMsg').style.color = 'var(--danger)'; }
});

checkSession();

// --- Editor toolbar: select all / copy / paste / clear / run ---
function setTools(on) { ['selAllBtn', 'copyBtn', 'pasteBtn', 'clearBtn', 'runBtn'].forEach(id => { document.getElementById(id).disabled = !on; }); }
const ed = () => document.getElementById('editor');
document.getElementById('selAllBtn').onclick = () => { ed().focus(); ed().select(); };
document.getElementById('copyBtn').onclick = async () => {
    const t = ed(); const txt = t.selectionStart !== t.selectionEnd ? t.value.slice(t.selectionStart, t.selectionEnd) : t.value;
    try { await navigator.clipboard.writeText(txt); } catch (e) { t.select(); document.execCommand('copy'); }
    setMsg('✅ Copy ho gaya.');
};
document.getElementById('pasteBtn').onclick = async () => {
    const t = ed();
    try {
        const txt = await navigator.clipboard.readText();
        t.setRangeText(txt, t.selectionStart, t.selectionEnd, 'end'); dirty = true; t.focus(); setMsg('✅ Paste ho gaya.');
    } catch (e) { setMsg('Browser ne paste ki ijazat nahi di — editor mein long-press karke Paste karein.', true); t.focus(); }
};
document.getElementById('clearBtn').onclick = () => { if (confirm('Poori file ka content saaf karna hai? (Save se pehle wapas nahi aayega)')) { ed().value = ''; dirty = true; } };
document.getElementById('runBtn').onclick = async () => {
    if (!selectedPath) return;
    try {
        await api('/file', { method: 'POST', body: JSON.stringify({ path: selectedPath, content: ed().value, autoRestart: 'force' }) });
        dirty = false; setMsg('▶ Save ho gaya — bot restart ho raha hai...');
    } catch (e) { setMsg(e.message, true); }
};
