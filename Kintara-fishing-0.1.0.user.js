// ==UserScript==
// @name         Kintara [Link$ Fishing]
// @namespace    https://kintara.gg/link-fishing
// @version      0.1.0
// @description  Autoclicker for fishing and join server after reload
// @author       Link$
// @match        https://kintara.gg/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function () {
    'use strict';

    if (window.__lfFishing) { window.__lfFishing.show(); return; }

    let frameCap = 0;
    (function setupFrameCap() {
        const rawRaf = window.requestAnimationFrame
            ? window.requestAnimationFrame.bind(window)
            : (cb => setTimeout(() => cb(performance.now()), 16));
        let lastTs = 0;
        window.requestAnimationFrame = function (cb) {
            if (frameCap <= 0) return rawRaf(cb);
            function throttle(time) {
                if (frameCap <= 0) { cb(time); return; }
                if (time - lastTs >= 1000 / frameCap) { lastTs = time; cb(time); }
                else rawRaf(throttle);
            }
            return rawRaf(throttle);
        };
    })();

    const opt = {
        baseMs: 35000,
        minDelayMs: 100,
        maxDelayMs: 1100,
        jitterPx: 2,
        holdMin: 30,
        holdMax: 90,
        fps: 7,
    };
    let capOn = false;
    function syncCap() { frameCap = capOn ? Math.max(1, opt.fps) : 0; }

    let cv = null;
    let aimX = null, aimY = null;
    let active = false;
    let folded = true;
    let castT = null, uiT = null;
    let fireAt = 0, begun = 0, hits = 0;

    let wasOn = false;
    let autoBack = true;
    let recMsg = '';
    let lastSrv = 0;
    let cvSteady = 0;

    const STORE_KEY = 'lfFishing.v1';
    function persist() {
        try {
            localStorage.setItem(STORE_KEY, JSON.stringify({
                aimX, aimY, wasOn, autoBack, capOn,
                baseMs: opt.baseMs, minDelayMs: opt.minDelayMs, maxDelayMs: opt.maxDelayMs, fps: opt.fps,
            }));
        } catch (e) { }
    }
    function restore() {
        try {
            const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
            if (!s) return;
            if (typeof s.aimX === 'number') aimX = s.aimX;
            if (typeof s.aimY === 'number') aimY = s.aimY;
            if (typeof s.wasOn === 'boolean') wasOn = s.wasOn;
            if (typeof s.autoBack === 'boolean') autoBack = s.autoBack;
            if (typeof s.baseMs === 'number') opt.baseMs = s.baseMs;
            if (typeof s.minDelayMs === 'number') opt.minDelayMs = s.minDelayMs;
            if (typeof s.maxDelayMs === 'number') opt.maxDelayMs = s.maxDelayMs;
            if (typeof s.fps === 'number') opt.fps = s.fps;
            if (typeof s.capOn === 'boolean') capOn = s.capOn;
        } catch (e) { }
        syncCap();
    }

    const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
    const hms = (ms) => {
        const s = Math.max(0, Math.floor(ms / 1000));
        const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
        return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    };

    function getCanvas() { return document.querySelector('canvas'); }

    function doCast() {
        if (!cv || aimX === null || aimY === null) return;
        const rect = cv.getBoundingClientRect();
        const x = rect.left + aimX + (Math.random() * 2 - 1) * opt.jitterPx;
        const y = rect.top + aimY + (Math.random() * 2 - 1) * opt.jitterPx;

        mEvt('mousemove', x, y); pEvt('pointermove', x, y);
        mEvt('mousedown', x, y); pEvt('pointerdown', x, y);
        setTimeout(() => {
            mEvt('mouseup', x, y); pEvt('pointerup', x, y);
            mEvt('click', x, y);
        }, randInt(opt.holdMin, opt.holdMax));

        hits++;
    }
    function mEvt(type, x, y) {
        cv.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0 }));
    }
    function pEvt(type, x, y) {
        cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 }));
    }

    function queueNext() {
        const reaction = randInt(opt.minDelayMs, opt.maxDelayMs);
        const delay = opt.baseMs + reaction;
        fireAt = Date.now() + delay;
        castT = setTimeout(() => { doCast(); paint(); queueNext(); }, delay);
    }

    function start() {
        cv = getCanvas();
        if (!cv) return status('Canvas not found', '#ffaa00');
        if (aimX === null) return status('Pick a point first!', '#ffaa00');
        if (active) return;
        active = true;
        wasOn = true;
        recMsg = '';
        begun = Date.now(); hits = 0;
        status('Running', '#00ff88');
        doCast();
        queueNext();
        if (!uiT) uiT = setInterval(onTick, 250);
        persist();
        paint();
    }
    function stop(reset = true) {
        if (!active && reset) { paint(); return; }
        active = false;
        clearTimeout(castT);
        fireAt = 0;
        if (reset) {
            wasOn = false;
            recMsg = '';
            status('Stopped', '#ffaa00');
            persist();
        }
        paint();
    }
    function onTick() { paint(); }

    let ui = null;

    function makeUI() {
        if (ui) return;
        if (!document.body) { setTimeout(makeUI, 50); return; }
        cv = getCanvas();

        ui = document.createElement('div');
        ui.id = 'lf-panel';
        ui.innerHTML = `
        <style>
          #lf-panel {
            position: fixed; top: 14px; right: 14px; z-index: 2147483647; width: 236px;
            background: linear-gradient(180deg, #23232b, #191920); color: #fff;
            font-family: Arial, system-ui, sans-serif; font-size: 13px;
            padding: 12px; border-radius: 12px; box-shadow: 0 10px 30px rgba(0, 0, 0, .55);
            border: 1px solid #3a3a46; user-select: none;
          }
          #lf-panel.min { width: auto; }
          #lf-panel.flash { animation: lf-fl .45s; }
          @keyframes lf-fl {
            0%   { box-shadow: 0 0 0 3px rgba(0, 255, 157, .7); }
            100% { box-shadow: 0 10px 30px rgba(0, 0, 0, .55); }
          }
          #lf-panel h1 {
            margin: 0; font-size: 14px; font-weight: 700;
            display: flex; justify-content: space-between; align-items: center; gap: 10px;
          }
          #lf-panel h1 .g {
            background: linear-gradient(90deg, #00ff9d, #37b6ff);
            -webkit-background-clip: text; background-clip: text; color: transparent;
          }
          #lf-panel #lf-body { margin-top: 8px; }
          #lf-panel .st { text-align: center; font-weight: 700; padding: 4px 0; }
          #lf-panel .cd { text-align: center; color: #00ff9d; font-size: 13px; min-height: 16px; margin-bottom: 4px; }
          #lf-panel .row {
            display: flex; justify-content: space-between; align-items: center;
            gap: 8px; padding: 3px 0; line-height: 18px;
          }
          #lf-panel .muted { color: #8a8a96; }
          #lf-panel .sec { margin-top: 8px; padding-top: 7px; border-top: 1px solid #34343e; }
          #lf-panel input {
            box-sizing: border-box !important; width: 74px; height: 28px;
            background: #13131a !important; color: #fff !important;
            border: 1px solid #4a4a58 !important; border-radius: 6px !important;
            padding: 0 8px !important; margin: 0 !important;
            font-family: Arial, system-ui, sans-serif !important; font-size: 13px !important;
            line-height: 26px !important; text-align: center !important;
            outline: none !important; -moz-appearance: textfield; appearance: textfield;
          }
          #lf-panel input:focus { border-color: #37b6ff !important; background: #1b1b24 !important; }
          #lf-panel input::-webkit-outer-spin-button,
          #lf-panel input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
          #lf-panel .half { width: 58px; }
          #lf-panel .delay { display: flex; gap: 6px; align-items: center; color: #8a8a96; }
          #lf-panel button {
            flex: 1; padding: 7px 8px; border: none; border-radius: 7px;
            color: #fff; cursor: pointer; font-size: 12px; font-weight: 600; transition: filter .15s;
          }
          #lf-panel button:hover:not(:disabled) { filter: brightness(1.15); }
          #lf-panel button:disabled { opacity: .4; cursor: not-allowed; }
          #lf-panel .brow { display: flex; gap: 6px; margin-top: 8px; }
          #lf-panel .toggle { cursor: pointer; color: #8a8a96; padding: 0 4px; font-weight: 400; }
          #lf-panel label.cb {
            display: flex; align-items: center; gap: 6px;
            color: #b5b5bd; cursor: pointer; font-size: 12px;
          }
          #lf-panel label.cb input { width: auto; height: auto; accent-color: #37b6ff; }
          #lf-panel #lf-mini {
            display: flex; align-items: center; gap: 7px;
            margin-top: 8px; font-size: 12px; white-space: nowrap;
          }
          #lf-panel .dot { width: 9px; height: 9px; border-radius: 50%; background: #777; flex: none; }
          #lf-panel .dot.on { background: #00ff88; box-shadow: 0 0 6px #00ff88; }
          #lf-panel .mbtns { display: flex; gap: 4px; margin-left: 8px; }
          #lf-panel #lf-mini button { flex: none; padding: 3px 8px; font-size: 12px; border-radius: 6px; line-height: 1; }
        </style>

        <h1>
          <span>🎣 <span class="g">Kintara [Link$ Fishing]</span></span>
          <span class="toggle" id="lf-min" title="Collapse / expand">▢</span>
        </h1>

        <div id="lf-mini">
          <span class="dot" id="lf-mdot"></span>
          <span id="lf-mcd" style="color:#00ff9d">—</span>
          <span class="muted">·</span>
          <span><b id="lf-mclicks">0</b> clk</span>
          <span class="mbtns">
            <button id="lf-mstart" title="Start" style="background:#0c9d4a">▶</button>
            <button id="lf-mstop" title="Stop" style="background:#b13838">■</button>
            <button id="lf-mset" title="Pick point" style="background:#3366cc">🎯</button>
          </span>
        </div>

        <div id="lf-body">
          <div class="st" id="lf-status">No point selected</div>
          <div class="cd" id="lf-cd">Next click: —</div>

          <div class="sec">
            <div class="row">
              <span class="muted">Interval, sec</span>
              <input type="number" id="lf-base" min="5" value="${opt.baseMs / 1000}">
            </div>
            <div class="row">
              <span class="muted">Delay, ms</span>
              <span class="delay">
                <input class="half" type="number" id="lf-dmin" min="0" step="50" value="${opt.minDelayMs}">–<input class="half" type="number" id="lf-dmax" min="0" step="50" value="${opt.maxDelayMs}">
              </span>
            </div>
            <div class="row">
              <label class="cb" title="After a server reboot, auto-pick a server, wait out the queue and resume - only if the clicker was running">
                <input type="checkbox" id="lf-auto"> auto-recovery
              </label>
            </div>
            <div class="row">
              <label class="cb" title="Limit the game frame rate - less CPU/GPU load">
                <input type="checkbox" id="lf-fpson"> FPS limit
              </label>
              <input type="number" id="lf-fps" min="1" max="60" value="${opt.fps}" style="width:54px">
            </div>
          </div>

          <div class="brow">
            <button id="lf-start" style="background:#0c9d4a">Start</button>
            <button id="lf-stop" style="background:#b13838">Stop</button>
          </div>
          <div class="brow">
            <button id="lf-set" style="background:#3366cc">Pick point</button>
          </div>

          <div class="sec">
            <div class="row">
              <span class="muted">Clicks</span>
              <span id="lf-clicks">0</span>
            </div>
            <div class="row">
              <span class="muted">Uptime</span>
              <span id="lf-run">00:00:00</span>
            </div>
          </div>
        </div>`;
        document.body.appendChild(ui);

        ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel', 'contextmenu',
            'keydown', 'keyup', 'keypress']
            .forEach(t => ui.addEventListener(t, e => e.stopPropagation()));

        ['keydown', 'keyup', 'keypress'].forEach(t =>
            window.addEventListener(t, e => { if (ui.contains(e.target)) e.stopImmediatePropagation(); }, true));

        ui.querySelector('#lf-min').onclick = () => { folded = !folded; applyFold(); };

        const baseI = ui.querySelector('#lf-base');
        baseI.onchange = () => {
            let v = parseInt(baseI.value);
            if (!(v >= 5)) v = 5;
            baseI.value = v;
            opt.baseMs = v * 1000;
            persist();
            if (active) { stop(false); start(); }
        };

        const dmin = ui.querySelector('#lf-dmin');
        dmin.onchange = () => {
            let v = parseInt(dmin.value);
            if (!(v >= 0)) v = 0;
            dmin.value = v;
            opt.minDelayMs = v;
            if (opt.maxDelayMs < v) {
                opt.maxDelayMs = v;
                ui.querySelector('#lf-dmax').value = v;
            }
            persist();
        };

        const dmax = ui.querySelector('#lf-dmax');
        dmax.onchange = () => {
            let v = parseInt(dmax.value);
            if (!(v >= opt.minDelayMs)) v = opt.minDelayMs;
            dmax.value = v;
            opt.maxDelayMs = v;
            persist();
        };

        const arI = ui.querySelector('#lf-auto');
        arI.checked = autoBack;
        arI.onchange = () => { autoBack = arI.checked; persist(); };

        const fpsOn = ui.querySelector('#lf-fpson');
        fpsOn.checked = capOn;
        fpsOn.onchange = () => { capOn = fpsOn.checked; syncCap(); persist(); };

        const fpsV = ui.querySelector('#lf-fps');
        fpsV.onchange = () => {
            let v = parseInt(fpsV.value);
            if (!(v >= 1)) v = 1;
            if (v > 60) v = 60;
            fpsV.value = v;
            opt.fps = v;
            syncCap();
            persist();
        };

        ui.querySelector('#lf-start').onclick = start;
        ui.querySelector('#lf-stop').onclick = () => stop(true);
        ui.querySelector('#lf-set').onclick = pickPoint;
        ui.querySelector('#lf-mstart').onclick = start;
        ui.querySelector('#lf-mstop').onclick = () => stop(true);
        ui.querySelector('#lf-mset').onclick = pickPoint;

        if (cv) status(aimX === null ? 'No point selected' : `Point: ${Math.round(aimX)}, ${Math.round(aimY)}`, '#fff');
        applyFold();
        paint();
        console.log('%c[Kintara [Link$ Fishing]] Loaded.', 'color:#0f0');
    }

    function applyFold() {
        if (!ui) return;
        ui.classList.toggle('min', folded);
        ui.querySelector('#lf-body').style.display = folded ? 'none' : 'block';
        ui.querySelector('#lf-mini').style.display = folded ? 'flex' : 'none';
        ui.querySelector('#lf-min').textContent = folded ? '▣' : '▢';
    }

    function paint() {
        if (!ui) return;
        const cdTxt = cdText();

        const cd = ui.querySelector('#lf-cd'); if (cd) cd.textContent = cdTxt;
        const c = ui.querySelector('#lf-clicks'); if (c) c.textContent = hits;
        const r = ui.querySelector('#lf-run'); if (r) r.textContent = hms(active ? Date.now() - begun : 0);

        const md = ui.querySelector('#lf-mdot'); if (md) md.classList.toggle('on', active || !!recMsg);
        const mcd = ui.querySelector('#lf-mcd'); if (mcd) mcd.textContent = active ? cdTxt.replace('Next click: ', '') : (recMsg || 'off');
        const mc = ui.querySelector('#lf-mclicks'); if (mc) mc.textContent = hits;
        const mr = ui.querySelector('#lf-mrun'); if (mr) mr.textContent = hms(active ? Date.now() - begun : 0);

        ['#lf-start', '#lf-mstart'].forEach(id => { const b = ui.querySelector(id); if (b) b.disabled = active; });
        ['#lf-stop', '#lf-mstop'].forEach(id => { const b = ui.querySelector(id); if (b) b.disabled = !active; });
    }

    function cdText() {
        if (active && fireAt) {
            const left = Math.max(0, Math.ceil((fireAt - Date.now()) / 1000));
            return left > 0 ? `Next click: ${left}s` : 'Clicking…';
        }
        if (recMsg) return recMsg;
        return 'Next click: —';
    }

    function status(txt, color) {
        const s = ui && ui.querySelector('#lf-status');
        if (s) { s.textContent = txt; if (color) s.style.color = color; }
    }

    function pickPoint() {
        stop(false);
        cv = getCanvas();
        if (!cv) return status('Canvas not found', '#ffaa00');
        const r = cv.getBoundingClientRect();
        const overlay = document.createElement('div');
        overlay.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${cv.offsetWidth}px;height:${cv.offsetHeight}px;z-index:2147483646;cursor:crosshair;background:rgba(255,0,0,.15)`;
        const cross = document.createElement('div');
        cross.style.cssText = 'position:absolute;width:16px;height:16px;border:2px solid #ff2d2d;border-radius:50%;pointer-events:none;transform:translate(-50%,-50%)';
        overlay.appendChild(cross);
        document.body.appendChild(overlay);
        overlay.addEventListener('mousemove', e => { cross.style.left = e.offsetX + 'px'; cross.style.top = e.offsetY + 'px'; });
        overlay.addEventListener('click', e => {
            aimX = e.offsetX; aimY = e.offsetY;
            overlay.remove();
            status(`Point: ${Math.round(aimX)}, ${Math.round(aimY)}`, '#fff');
            persist();
        }, { once: true });
    }

    function bestServer(root) {
        const cards = Array.from(root.querySelectorAll('.kintara-server-card'));
        if (!cards.length) return null;
        const rank = { open: 0, low: 1, medium: 2, med: 2, high: 3, full: 4 };
        const scored = cards.map(card => {
            const name = (card.querySelector('.kintara-server-card__name')?.textContent || '').trim();
            const hint = (card.querySelector('.kintara-server-card__hint')?.textContent || '').trim();
            const popEl = card.querySelector('.kintara-server-card__pop');
            const bucket = (popEl?.getAttribute('data-bucket') || popEl?.textContent || '').trim().toLowerCase();
            const qm = hint.match(/(\d+)\s*in\s*queue/i);
            const queue = qm ? parseInt(qm[1], 10) : 0;
            const bucketRank = (bucket in rank) ? rank[bucket] : 2;
            return { card, name, queue, bucketRank };
        });
        scored.sort((a, b) => a.queue - b.queue || a.bucketRank - b.bucketRank);
        return scored[0];
    }

    function onServerList(root) {
        if (!(wasOn && autoBack)) { recMsg = ''; return; }
        if (active) stop(false);
        const now = Date.now();
        if (now - lastSrv < 4000) { recMsg = 'picking server…'; paint(); return; }
        const best = bestServer(root);
        if (!best) { recMsg = 'picking server…'; paint(); return; }
        lastSrv = now;
        recMsg = `server: ${best.name}`;
        paint();
        try {
            best.card.click();
            console.log('[Link$ Fishing] picked', best.name, '(queue', best.queue + ', load', best.bucketRank + ')');
        } catch (e) { console.error('[Link$ Fishing] click server', e); }
    }

    function guard() {
        const sel = document.querySelector('.kintara-server-select-root');
        if (sel) { cvSteady = 0; onServerList(sel); return; }
        if (!(wasOn && autoBack)) return;
        if (active) { if (recMsg) { recMsg = ''; paint(); } return; }
        if (aimX === null) return;
        if (getCanvas()) {
            cvSteady++;
            recMsg = 'resuming…';
            if (cvSteady >= 2) {
                recMsg = ''; cvSteady = 0;
                console.log('[Link$ Fishing] auto-resuming clicker');
                start();
            } else paint();
        } else { cvSteady = 0; recMsg = 'waiting for load…'; paint(); }
    }

    function boot() {
        restore();
        makeUI();
        setInterval(guard, 1000);
    }
    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot, { once: true });

    window.__lfFishing = {
        start, stop, opt,
        get armed() { return wasOn; },
        show: () => ui && (ui.style.display = 'block'),
        hide: () => ui && (ui.style.display = 'none'),
        reset: () => { try { localStorage.removeItem(STORE_KEY); } catch (e) { } },
    };
})();
