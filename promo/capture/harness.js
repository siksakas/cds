// Runs inside the page before any of the app's scripts. It takes over the clock, so the app's
// own animation (drops, slides, lifts) advances one fixed step at a time, and adds helpers the
// shot scripts use: layout changes, smooth transform tweens and a scripted camera.
(function () {
    // ---------- A clock we step by hand ----------
    let now = 0;
    const queue = [];
    performance.now = function () { return now; };
    Date.now = function () { return 1767225600000 + now; };
    window.requestAnimationFrame = function (cb) { queue.push(cb); return queue.length; };
    window.cancelAnimationFrame = function () {};
    const SIM_HZ = 60;
    window.__tick = function () {
        now += 1000 / SIM_HZ;
        window.__simTick = (window.__simTick || 0) + 1;
        const cbs = queue.splice(0);
        for (const cb of cbs) cb(now);
    };

    // ---------- Start-up state ----------
    localStorage.setItem("dig_owned", "[]");
    localStorage.setItem("dig_layout", JSON.stringify({ shelves: [{ piles: [] }], things: [], frame: { type: "wall", wood: "birch" } }));
    localStorage.setItem("dig_shadows", "on");

    // Only the canvas, edge to edge
    document.addEventListener("DOMContentLoaded", function () {
        const s = document.createElement("style");
        s.textContent = `
            .dig, .home-info, .shelf-frame, .shelf-tip, .player, .toast, .skip { display: none !important; }
            .home::before { inset: 0 !important; border-radius: 0 !important; }
            .room { inset: 0 !important; border-radius: 0 !important; }
            * { cursor: none !important; }
        `;
        document.head.appendChild(s);
    });

    // ---------- Easing ----------
    const bez = function (x1, y1, x2, y2) {
        return function (t) {
            if (t <= 0) return 0;
            if (t >= 1) return 1;
            let lo = 0, hi = 1, u = t;
            for (let i = 0; i < 30; i++) {
                u = (lo + hi) / 2;
                const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
                if (x < t) lo = u; else hi = u;
            }
            return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
        };
    };
    const EASE = {
        out: bez(0.22, 1, 0.36, 1),
        swift: bez(0.4, 0, 0.2, 1),
        smooth: bez(0.65, 0, 0.35, 1),
        inQuad: function (t) { return t * t; },
    };
    window.__EASE = EASE;
    const clamp01 = function (t) { return Math.max(0, Math.min(1, t)); };
    window.__ramp = function (f, start, dur, ease) { return (ease || EASE.smooth)(clamp01((f - start) / dur)); };

    // ---------- Transform tweens ----------
    // A tween moves one object (a case's or thing's holder) from a remembered world pose to its
    // new resting pose: position along a path (with an optional arc up), turn by slerp.
    const tweens = new Map(); // holder -> tween
    window.__tweens = tweens;

    // How far through the tween, with a gravity fall and a small settle for drops
    function dropCurve(t) {
        // fall with gravity for the first 70%, then two small damped bounces
        const T = 0.72;
        if (t < T) return (t / T) * (t / T);
        const u = (t - T) / (1 - T);
        return 1 - Math.abs(Math.sin(u * Math.PI * 1.5)) * 0.035 * (1 - u);
    }

    window.__capTween = function (holder, from, opts) {
        const cap = window.__cap;
        const THREE = cap.THREE;
        holder.updateMatrixWorld(true);
        const to = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
        holder.matrixWorld.decompose(to.p, to.q, to.s);
        tweens.set(holder, Object.assign({ from: from, to: to, start: window.__simTick, dur: 36, arc: 0, kind: "move" }, opts));
        holder.visible = opts && opts.hideUntilStart ? false : holder.visible;
    };

    window.__poseOf = function (obj) {
        const THREE = window.__cap.THREE;
        obj.updateMatrixWorld(true);
        const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        obj.matrixWorld.decompose(p, q, s);
        return { p: p, q: q, s: s };
    };

    // A case tween moves the case itself (not just its holder): the app turns a leaning or
    // stacked case with an object inside the holder, so the holder is placed each step so the
    // case ends up at the in-between pose. Its turn can lag its move a little (it tips after it starts sliding).
    window.__capCaseTween = function (holder, caseObj, from, opts) {
        const THREE = window.__cap.THREE;
        holder.updateMatrixWorld(true);
        const inner = new THREE.Matrix4().copy(holder.matrixWorld).invert().multiply(caseObj.matrixWorld);
        const to = window.__poseOf(caseObj);
        tweens.set(holder, Object.assign({ kind: "case", from: from, to: to, innerInv: inner.clone().invert(), start: window.__simTick, dur: 40, arc: 0, lag: 0 }, opts));
    };

    function applyTweens() {
        const THREE = window.__cap.THREE;
        for (const [holder, tw] of tweens) {
            if (tw.kind === "case") {
                const t = clamp01((window.__simTick - tw.start) / tw.dur);
                const ep = EASE.swift(t);
                const er = EASE.swift(clamp01((t - tw.lag) / (1 - tw.lag)));
                const p = tw.from.p.clone().lerp(tw.to.p, ep);
                p.y += Math.sin(Math.PI * t) * tw.arc;
                const q = tw.from.q.clone().slerp(tw.to.q, er);
                const m = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)).multiply(tw.innerInv);
                const hp = new THREE.Vector3(), hq = new THREE.Quaternion(), hs = new THREE.Vector3();
                m.decompose(hp, hq, hs);
                holder.position.copy(hp);
                holder.quaternion.copy(hq);
                if (t >= 1) { tweens.delete(holder); holder.quaternion.identity(); }
                continue;
            }
            const raw = (window.__simTick - tw.start) / tw.dur;
            if (raw < 0) {
                holder.visible = !tw.hideUntilStart;
                if (tw.hideUntilStart) continue;
            } else holder.visible = true;
            const t = clamp01(raw);
            const e = tw.kind === "drop" ? dropCurve(t) : EASE.swift(t);
            const p = tw.from.p.clone().lerp(tw.to.p, e);
            p.y += Math.sin(Math.PI * clamp01(t)) * tw.arc;
            const q = tw.from.q.clone().slerp(tw.to.q, tw.kind === "drop" ? Math.min(1, e) : e);
            holder.position.copy(p);
            holder.quaternion.copy(q);
            if (t >= 1) {
                tweens.delete(holder);
                holder.quaternion.copy(tw.to.q);
            }
        }
    }

    // ---------- Camera ----------
    // __camState = { pos: [x,y,z], target: [x,y,z], fov }
    window.__camHook = function () {
        const cap = window.__cap;
        applyTweens();
        const c = window.__camState;
        if (!c) { cap.controls.update(); return; }
        if (c.shift) cap.camera.setViewOffset(1920, 1080, -c.shift, 0, 1920, 1080);
        else cap.camera.clearViewOffset();
        cap.camera.fov = c.fov || 28;
        cap.camera.position.set(c.pos[0], c.pos[1], c.pos[2]);
        cap.camera.up.set(0, 1, 0);
        cap.camera.lookAt(c.target[0], c.target[1], c.target[2]);
        cap.camera.updateProjectionMatrix();
    };
})();
