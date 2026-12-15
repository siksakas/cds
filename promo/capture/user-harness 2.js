// For the screen-recording promo (user.mjs). Runs in the page before any of the app's scripts.
// The app runs as it is, with its UI showing: this only takes over the clock, so everything that
// moves (three.js, the app's own easing, CSS transitions and animations) advances one fixed step
// at a time, however long each screenshot takes.
(function () {
    let now = 0;
    const queue = [];
    performance.now = function () { return now; };
    Date.now = function () { return 1767225600000 + now; };
    window.requestAnimationFrame = function (cb) { queue.push(cb); return queue.length; };
    window.cancelAnimationFrame = function () {};

    // CSS transitions and animations: hold each one still, and set its time by hand
    function stepCss() {
        for (const a of document.getAnimations()) {
            if (a.__t0 === undefined) {
                a.__t0 = now;
                a.pause();
            }
            a.currentTime = now - a.__t0;
        }
    }

    window.__tick = function () {
        now += 1000 / 60;
        stepCss();
        const cbs = queue.splice(0);
        for (const cb of cbs) cb(now);
    };
    window.__now = function () { return now; };

    // Nothing in the app needs the clock to run before the first frame, apart from settling in
    window.__settle = function (steps) {
        for (let i = 0; i < steps; i++) window.__tick();
    };
})();
