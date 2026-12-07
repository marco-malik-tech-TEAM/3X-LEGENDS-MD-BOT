'use strict';
/**
 * Streaming file upload — no body parser, no base64, no RAM spike.
 * The browser sends the raw file as the request body; it is piped straight to disk
 * (to "<name>.part-xxxx", renamed only when the whole file arrived), so a 3–5 GB upload
 * uses a few MB of memory and a dropped connection never leaves a half-written file in place.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const fmtLimit = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GB' : (b / 1048576).toFixed(0) + ' MB');

function freeBytes(dir) {
    try { const s = fs.statfsSync(dir); return Number(s.bavail) * Number(s.bsize); } catch (e) { return Infinity; }
}

/**
 * @param req/res   node http objects
 * @param target    absolute destination path (already validated by the caller)
 * @param maxBytes  hard limit in bytes
 * @returns Promise<{ bytes }>  (response is already sent)
 */
function streamUpload(req, res, target, maxBytes) {
    return new Promise((resolve) => {
        const fail = (status, msg) => {
            if (!res.headersSent) res.status ? res.status(status).json({ error: msg }) : (res.writeHead(status, { 'Content-Type': 'application/json' }), res.end(JSON.stringify({ error: msg })));
            resolve(null);
        };
        const declared = Number(req.headers['content-length'] || 0);
        if (declared && declared > maxBytes) return fail(413, `File bahut badi hai (limit ${fmtLimit(maxBytes)}).`);

        try { fs.mkdirSync(path.dirname(target), { recursive: true }); } catch (e) { return fail(400, e.message); }
        if (declared && freeBytes(path.dirname(target)) < declared + 50 * 1048576) return fail(507, 'Server par itni free jagah nahi hai (disk/volume full).');
        try { if (fs.existsSync(target) && fs.statSync(target).isDirectory()) return fail(400, 'Is naam ka folder pehle se maujood hai.'); } catch (e) {}

        const tmp = `${target}.part-${crypto.randomBytes(4).toString('hex')}`;
        const out = fs.createWriteStream(tmp);
        let bytes = 0, done = false;
        const cleanup = () => { try { out.destroy(); } catch (e) {} fs.unlink(tmp, () => {}); };

        req.on('data', (chunk) => {
            bytes += chunk.length;
            if (bytes > maxBytes && !done) { done = true; req.unpipe(out); cleanup(); fail(413, `File limit (${fmtLimit(maxBytes)}) se badi hai.`); req.resume(); }
        });
        req.on('aborted', () => { if (!done) { done = true; cleanup(); resolve(null); } });
        req.on('error', () => { if (!done) { done = true; cleanup(); fail(400, 'Upload beech mein toot gaya.'); } });
        out.on('error', (e) => { if (!done) { done = true; cleanup(); fail(500, e.code === 'ENOSPC' ? 'Disk full ho gayi.' : e.message); } });
        out.on('finish', () => {
            if (done) return;
            done = true;
            if (declared && bytes !== declared) { fs.unlink(tmp, () => {}); return fail(400, 'File adhoori aayi (size match nahi hua). Dobara upload karein.'); }
            try { fs.renameSync(tmp, target); } catch (e) { fs.unlink(tmp, () => {}); return fail(500, e.message); }
            resolve({ bytes });
        });
        req.pipe(out);
    });
}

module.exports = { streamUpload, freeBytes };
