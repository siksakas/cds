// A shelf is saved as a layout, not a recording. Give the actual 3D parts an
// entrance in shelf order. Every pose uses absolute time, so rewinding never
// needs to remove a record or change the saved layout.
export function buildReplay(frame, piles, things, motion) {
    const steps = [];
    let next = 0;

    function enter(group, rise, forward, delay) {
        const { y, z } = group.position;
        steps.push({ group, y, z, rise, forward, start: next });
        next += delay;
    }

    // Slide the frame into place, then fit the planks from the bottom up.
    if (frame.group.children.length > frame.rows.length) enter(frame.group, 0, 14, 200);
    for (let i = frame.rows.length - 1; i >= 0; i--) enter(frame.rows[i], 0, 18, 160);
    next += 260;

    function place(item, row) {
        // A replay can begin while a purchase is still falling or a pile is sliding.
        item.lift = item.pull = item.slideX = item.slideY = 0;
        if (item.record) item.drop = item.dropAt = 0;
        item.group.position.set(item.restX, item.restY, item.restZ);

        // Don't drop a case through the plank above it. Tall items and models
        // slide in from the front, along with the racks they sit in.
        const clearance = motion.rowSpace - (item.box.max.y - item.restY);
        const open = row === 0 && !motion.hasTop;
        const height = open ? motion.drop : Math.min(motion.drop, Math.max(0, clearance));
        const drop = item.record || ["game", "book", "magazine", "pile"].includes(item.thing.kind);
        if (drop && height > 3) enter(item.group, height, 0, motion.stagger);
        else enter(item.group, 0, 14, 240);
    }

    const groups = [...piles, ...things].sort((a, b) => a.row - b.row || a.left - b.left);
    for (const group of groups) {
        if (group.rack) {
            group.rack.position.set(group.left, group.parts[0].restY, 0);
            enter(group.rack, 0, 16, 280);
        }
        // A stacked pile's parts already run from the bottom case to the top.
        for (const item of group.parts) place(item, group.row);
        next += 95;
    }

    return {
        duration: next + 650,
        show(ms) {
            for (const step of steps) {
                const elapsed = ms - step.start;
                step.group.visible = elapsed >= 0;
                if (elapsed < 0) continue;
                // Match the shelf's drop and slide easing at any refresh rate.
                const decay = step.rise ? motion.dropDecay : 1 - motion.slideEase;
                const remaining = motion.reduced || elapsed >= 850 ? 0 : Math.pow(decay, elapsed * 60 / 1000);
                step.group.position.y = step.y + step.rise * remaining;
                step.group.position.z = step.z + step.forward * remaining;
            }
        },
    };
}

function clock(ms) {
    const seconds = Math.floor(ms / 1000);
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

// Use the shelf's render loop as the only clock. The orbit controls stay live
// even while playback is paused or the user is scrubbing.
export function createReplay(prepare, frameView) {
    const home = document.getElementById("home");
    const list = document.getElementById("shelf");
    const button = document.getElementById("replay-shelf");
    const controls = document.getElementById("replay-controls");
    const toggle = document.getElementById("replay-toggle");
    const position = document.getElementById("replay-position");
    const time = document.getElementById("replay-time");
    let timeline = null;
    let elapsed = 0;
    let last = 0;
    let paused = false;

    function pause(on) {
        paused = on;
        last = performance.now();
        controls.classList.toggle("paused", on);
        toggle.title = on ? "Resume replay" : "Pause replay";
        toggle.setAttribute("aria-label", toggle.title);
    }

    function seek(ms) {
        elapsed = Math.min(ms, timeline.duration);
        timeline.show(elapsed);
        position.value = Math.round(elapsed);
        const label = clock(elapsed) + " / " + clock(timeline.duration);
        if (time.textContent !== label) {
            time.textContent = label;
            position.setAttribute("aria-valuetext", label);
        }
    }

    function restart() {
        seek(0);
        pause(false);
    }

    function finish() {
        if (!timeline) return;
        timeline.show(timeline.duration);
        timeline = null;
        list.inert = false;
        home.classList.remove("replaying");
        const returnFocus = controls.contains(document.activeElement);
        controls.hidden = true;
        frameView(true);
        if (returnFocus) button.focus({ preventScroll: true });
    }

    button.addEventListener("click", function () {
        timeline = prepare();
        list.inert = true;
        home.classList.add("replaying");
        controls.hidden = false;
        frameView();
        position.max = timeline.duration;
        restart();
        toggle.focus({ preventScroll: true });
    });
    toggle.addEventListener("click", function () {
        if (elapsed >= timeline.duration) restart();
        else pause(!paused);
    });
    document.getElementById("replay-restart").addEventListener("click", restart);
    document.getElementById("replay-done").addEventListener("click", finish);
    position.addEventListener("input", function () {
        pause(true);
        seek(position.valueAsNumber);
    });
    document.addEventListener("keydown", function (event) {
        if (timeline && event.key === "Escape") finish();
    });
    document.addEventListener("visibilitychange", function () {
        if (timeline && document.hidden) pause(true);
    });

    return {
        get active() { return !!timeline; },
        finish,
        tick(now) {
            if (paused) return;
            seek(elapsed + now - last);
            last = now;
            if (elapsed >= timeline.duration) finish();
        },
    };
}
