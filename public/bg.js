'use strict';
// Live background: red rain streaks, rising embers and a drifting constellation that reacts to touch/mouse.
(() => {
    const c = document.getElementById('bg'); const ctx = c.getContext('2d');
    let W, H, DPR = Math.min(window.devicePixelRatio || 1, 2);
    const pointer = { x: -999, y: -999 };
    const rain = [], embers = [], stars = [];
    const rnd = (a, b) => a + Math.random() * (b - a);

    function resize() {
        W = innerWidth; H = innerHeight;
        c.width = W * DPR; c.height = H * DPR; c.style.width = W + 'px'; c.style.height = H + 'px';
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
        rain.length = embers.length = stars.length = 0;
        const small = W < 600;
        for (let i = 0; i < (small ? 55 : 110); i++) rain.push({ x: rnd(0, W), y: rnd(-H, H), l: rnd(12, 38), v: rnd(5, 12), a: rnd(.12, .4) });
        for (let i = 0; i < (small ? 28 : 60); i++) embers.push({ x: rnd(0, W), y: rnd(0, H), r: rnd(.8, 2.6), v: rnd(.3, 1.1), s: rnd(0, 6.28), a: rnd(.3, .9) });
        for (let i = 0; i < (small ? 26 : 55); i++) stars.push({ x: rnd(0, W), y: rnd(0, H), vx: rnd(-.25, .25), vy: rnd(-.25, .25) });
    }
    addEventListener('resize', resize);
    addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; });
    addEventListener('pointerleave', () => { pointer.x = pointer.y = -999; });

    function frame(t) {
        ctx.clearRect(0, 0, W, H);
        // pulsing blood-moon glow
        const g = ctx.createRadialGradient(W / 2, H * .28, 10, W / 2, H * .28, Math.max(W, H) * .6);
        const p = .22 + Math.sin(t / 1800) * .05;
        g.addColorStop(0, `rgba(255,30,50,${p})`); g.addColorStop(.5, 'rgba(120,0,20,.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

        // constellation lines
        ctx.lineWidth = 1;
        for (const s of stars) {
            s.x += s.vx; s.y += s.vy;
            if (s.x < 0 || s.x > W) s.vx *= -1; if (s.y < 0 || s.y > H) s.vy *= -1;
            const dx = s.x - pointer.x, dy = s.y - pointer.y, d = Math.hypot(dx, dy);
            if (d < 120) { s.x += dx / d * 1.2; s.y += dy / d * 1.2; }
        }
        for (let i = 0; i < stars.length; i++) {
            for (let j = i + 1; j < stars.length; j++) {
                const d = Math.hypot(stars[i].x - stars[j].x, stars[i].y - stars[j].y);
                if (d < 130) { ctx.strokeStyle = `rgba(255,60,80,${.22 * (1 - d / 130)})`; ctx.beginPath(); ctx.moveTo(stars[i].x, stars[i].y); ctx.lineTo(stars[j].x, stars[j].y); ctx.stroke(); }
            }
            ctx.fillStyle = 'rgba(255,120,130,.8)'; ctx.beginPath(); ctx.arc(stars[i].x, stars[i].y, 1.6, 0, 6.28); ctx.fill();
        }
        // rain
        ctx.lineWidth = 1.2;
        for (const r of rain) {
            r.y += r.v; r.x -= r.v * .15;
            if (r.y > H + 40) { r.y = -40; r.x = rnd(0, W + 60); }
            ctx.strokeStyle = `rgba(255,70,90,${r.a})`; ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x + r.l * .15, r.y - r.l); ctx.stroke();
        }
        // embers
        for (const e of embers) {
            e.y -= e.v; e.x += Math.sin(t / 900 + e.s) * .5;
            if (e.y < -10) { e.y = H + 10; e.x = rnd(0, W); }
            ctx.fillStyle = `rgba(255,${120 + (e.s * 20) % 100},60,${e.a * (.6 + .4 * Math.sin(t / 300 + e.s))})`;
            ctx.shadowColor = '#ff2a3d'; ctx.shadowBlur = 8; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 6.28); ctx.fill(); ctx.shadowBlur = 0;
        }
        requestAnimationFrame(frame);
    }
    resize(); requestAnimationFrame(frame);
})();
