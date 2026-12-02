/* ============================================================
 * 手机端触屏控制 —— 《教室偷吃比赛》
 *
 * 左摇杆：移动（只在“选食物 / 选座位”走动阶段出现）
 * 右半屏：手指在空白处滑动 = 转视角（模拟鼠标右键拖拽）
 * 右下角按钮：偷吃阶段专用（转头 / 看讲台 / 举书 / 偷吃 / 1·2·3 换食物）
 *
 * 不修改游戏任何玩法逻辑，只做“输入转换 + 按钮”。
 * 电脑上调试：网址后加 ?touch=1；再加 &debug=1 可显示当前阶段。
 * ============================================================ */
(function () {
    'use strict';

    const params = new URLSearchParams(location.search);
    const forceTouch = params.has('touch') || params.get('mobile') === '1';
    const isTouch =
        forceTouch ||
        window.matchMedia("(hover: none) and (pointer: coarse)").matches ||
        (navigator.maxTouchPoints > 0 && window.matchMedia("(pointer: coarse)").matches);

    if (!isTouch) return;
    if (!window.nipplejs) {
        console.error("nipplejs 加载失败：请确认 nipplejs.min.js 与 index.html 在同一目录");
        return;
    }
    if (!document.getElementById('menu')) return;

    const DEAD_ZONE = 0.2;          // 摇杆死区
    const LOOK_ZONE_START = 0.45;   // 屏幕右侧 55% 都能滑动转视角（改这里可以调范围）
    const LOOK_THRESHOLD = 10;      // 滑动超过多少像素才算“拖视角”（否则算点击）
    // 【开关】走动阶段（选食物 / 选座位）是否也隐藏左摇杆。
    // 注意：这个阶段要靠左摇杆走到零食柜，隐藏后会走不动，一般保持 false。
    const HIDE_STICK_IN_EXPLORE = false;

    /* ---------- 1. 样式 ---------- */
    const style = document.createElement('style');
    style.textContent = [
        '#joystick-zone{position:fixed;left:18px;bottom:22px;width:150px;height:150px;z-index:9999;touch-action:none;}',
        '#action-pad{position:fixed;right:10px;bottom:10px;z-index:9999;display:grid;',
        'grid-template-columns:repeat(4,54px);gap:6px;}',
        '#action-pad button{width:54px;height:54px;padding:0;margin:0;border:1px solid #ffffff3d;border-radius:12px;',
        'background:#14202ee6;color:#f2f6fa;display:flex;flex-direction:column;align-items:center;justify-content:center;',
        'gap:1px;font-family:inherit;touch-action:none;user-select:none;-webkit-user-select:none;',
        '-webkit-tap-highlight-color:transparent;}',
        '#action-pad button .g{font-size:19px;line-height:1;}',
        '#action-pad button .t{font-size:9px;line-height:1;opacity:.82;}',
        '#action-pad button.eat{background:#b8452ee6;border-color:#ffb19966;}',
        '#action-pad button.book{background:#1f4477e6;border-color:#9cc9ff66;}',
        '#action-pad button.active{transform:scale(.94);filter:brightness(1.35);}',
        /* 手机上隐藏键盘操作提示，给按钮腾地方 */
        '@media (hover:none),(pointer:coarse){#walkControls,#hud .controlsHint{display:none;}}'
    ].join('');
    (document.head || document.body).appendChild(style);

    /* ---------- 2. 键盘事件桥（按钮用） ---------- */
    const heldKeys = new Set();

    function makeKeyEvent(type, code) {
        const event = new KeyboardEvent(type, {
            code: code,
            key: code,
            bubbles: true,
            cancelable: true
        });
        if (!event.code) {
            try {
                Object.defineProperty(event, "code", { get: function () { return code; } });
            } catch (e) { /* 忽略 */ }
        }
        return event;
    }

    function pressKey(code) {
        if (heldKeys.has(code)) return;
        heldKeys.add(code);
        window.dispatchEvent(makeKeyEvent('keydown', code));
    }

    function releaseKey(code) {
        if (!heldKeys.has(code)) return;
        heldKeys.delete(code);
        window.dispatchEvent(makeKeyEvent('keyup', code));
    }

    function tapKey(code) {
        pressKey(code);
        window.setTimeout(function () { releaseKey(code); }, 90);
    }

    // 游戏切场景会 clearInput() 清空按键，这里定期补按一次
    window.setInterval(function () {
        heldKeys.forEach(function (code) {
            window.dispatchEvent(makeKeyEvent('keydown', code));
        });
    }, 150);

    /* ---------- 3. 左摇杆：移动 ---------- */
    window.mobileMove = { forward: 0, sideways: 0 };

    function setMove(vector) {
        const x = vector && typeof vector.x === 'number' ? vector.x : 0;
        const y = vector && typeof vector.y === 'number' ? vector.y : 0;
        window.mobileMove.sideways = Math.abs(x) > DEAD_ZONE ? x : 0;
        window.mobileMove.forward = Math.abs(y) > DEAD_ZONE ? y : 0;
    }

    const moveZone = document.createElement('div');
    moveZone.id = 'joystick-zone';
    document.body.appendChild(moveZone);

    const moveStick = nipplejs.create({
        zone: moveZone,
        mode: 'static',
        position: { left: '50%', top: '50%' },
        size: 130,
        color: 'white',
        restOpacity: 0.45,
        fadeTime: 120
    });

    moveStick.on('move', function (event) {
        setMove(event && event.data ? event.data.vector : null);
    });
    moveStick.on('end', function () {
        setMove(null);
    });

    /* ---------- 4. 右半屏滑动 = 转视角 ---------- */
    // 复用游戏自带的“鼠标右键拖拽”逻辑：合成 mousedown/mousemove/mouseup，
    // 这样视角方向和灵敏度跟电脑上完全一致，也不用改游戏的相机代码。
    let lookEnabled = false;
    let drag = null;
    let blockClickUntil = 0;
    let lastTouchAt = 0;

    function findTouch(list, id) {
        if (!list) return null;
        for (let i = 0; i < list.length; i += 1) {
            if (list[i].identifier === id) return list[i];
        }
        return null;
    }

    function inControls(target) {
        return !!(target && target.closest &&
            target.closest('#joystick-zone, #action-pad, button, dialog, #mobile-debug'));
    }

    function synthMouse(type, target, x, y, buttons) {
        const event = new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: x,
            clientY: y,
            button: 2,
            buttons: buttons
        });
        event.__mobileLook = true;
        target.dispatchEvent(event);
    }

    function endDrag(x, y) {
        synthMouse('mouseup', window, x, y, 0);
        blockClickUntil = Date.now() + 400;
    }

    document.addEventListener('touchstart', function (e) {
        lastTouchAt = Date.now();
        if (!lookEnabled || drag) return;
        const touch = e.changedTouches && e.changedTouches[0];
        if (!touch) return;
        if (inControls(e.target)) return;
        if (touch.clientX < window.innerWidth * LOOK_ZONE_START) return;
        drag = {
            id: touch.identifier,
            x0: touch.clientX,
            y0: touch.clientY,
            started: false
        };
    }, { capture: true, passive: true });

    document.addEventListener('touchmove', function (e) {
        if (!drag) return;
        const touch = findTouch(e.changedTouches, drag.id);
        if (!touch) return;

        if (!drag.started) {
            const dx = touch.clientX - drag.x0;
            const dy = touch.clientY - drag.y0;
            if (Math.hypot(dx, dy) < LOOK_THRESHOLD) return;
            drag.started = true;
            synthMouse('mousedown', document.body, drag.x0, drag.y0, 2);
            synthMouse('mousemove', document, drag.x0, drag.y0, 2);
        }

        if (e.cancelable) e.preventDefault();
        synthMouse('mousemove', document, touch.clientX, touch.clientY, 2);
    }, { capture: true, passive: false });

    document.addEventListener('touchend', function (e) {
        if (!drag) return;
        const touch = findTouch(e.changedTouches, drag.id);
        if (!touch) return;
        if (drag.started) {
            if (e.cancelable) e.preventDefault();
            endDrag(touch.clientX, touch.clientY);
        }
        drag = null;
    }, { capture: true, passive: false });

    document.addEventListener('touchcancel', function () {
        if (!drag) return;
        if (drag.started) endDrag(drag.x0, drag.y0);
        drag = null;
    }, { capture: true });

    // 拖完视角后浏览器还会补一个 click，会误触发“点击互动”，这里挡掉；
    // 但按钮上的点击要放行。
    document.addEventListener('click', function (e) {
        if (Date.now() > blockClickUntil) return;
        if (e.target && e.target.closest && e.target.closest('button')) return;
        e.stopPropagation();
        e.preventDefault();
    }, true);

    // 触屏产生的兼容 mousedown 会被游戏当成“左键按下 = 偷吃”，这里一并挡掉
    document.addEventListener('mousedown', function (e) {
        if (e.__mobileLook) return;
        if (Date.now() - lastTouchAt > 900) return;
        e.stopPropagation();
    }, true);

    /* ---------- 5. 偷吃阶段的按钮面板 ---------- */
    // 摆位：第一排是视角/防御，第二排是食物和偷吃
    const PAD_BUTTONS = [
        { code: 'ArrowLeft', glyph: '↺', text: '左转', hold: true },
        { code: 'ArrowRight', glyph: '↻', text: '右转', hold: true },
        { code: 'KeyR', glyph: 'R', text: '讲台', hold: false },
        { code: 'ShiftLeft', glyph: '⇧', text: '举书', hold: true, cls: 'book' },
        { code: 'Digit1', glyph: '1', text: '食物', hold: false },
        { code: 'Digit2', glyph: '2', text: '食物', hold: false },
        { code: 'Digit3', glyph: '3', text: '食物', hold: false },
        { code: 'Space', glyph: '吃', text: '偷吃', hold: true, cls: 'eat' }
    ];

    const pad = document.createElement('div');
    pad.id = 'action-pad';

    PAD_BUTTONS.forEach(function (cfg) {
        const btn = document.createElement('button');
        btn.type = 'button';
        if (cfg.cls) btn.className = cfg.cls;
        btn.setAttribute('aria-label', cfg.text);

        const glyph = document.createElement('span');
        glyph.className = 'g';
        glyph.textContent = cfg.glyph;

        const label = document.createElement('span');
        label.className = 't';
        label.textContent = cfg.text;

        btn.appendChild(glyph);
        btn.appendChild(label);

        let down = false;

        function start(e) {
            if (e.cancelable) e.preventDefault();
            if (down) return;
            down = true;
            btn.classList.add('active');
            if (cfg.hold) pressKey(cfg.code);
            else tapKey(cfg.code);
            try { btn.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        }

        function end() {
            if (!down) return;
            down = false;
            btn.classList.remove('active');
            releaseKey(cfg.code);
        }

        btn.addEventListener('pointerdown', start);
        btn.addEventListener('pointerup', end);
        btn.addEventListener('pointercancel', end);
        btn.addEventListener('lostpointercapture', end);

        pad.appendChild(btn);
    });

    document.body.appendChild(pad);

    function releasePadKeys() {
        Array.from(heldKeys).forEach(releaseKey);
        const buttons = pad.querySelectorAll('button');
        for (let i = 0; i < buttons.length; i += 1) buttons[i].classList.remove('active');
    }

    /* ---------- 6. 按游戏阶段自动显示 / 隐藏 ---------- */
    // 依据游戏自己切换 DOM 的规律判断当前阶段，不需要改 index.html：
    //   主菜单   -> #menu 可见
    //   选零食柜 -> #lockerExit 可见
    //   偷吃中   -> #hud 可见（此时 #selection 隐藏）
    //   藏粮食   -> #hideControls 可见
    //   走动中   -> #selection 可见（选食物 / 选座位）
    function byId(id) { return document.getElementById(id); }

    function detectMode() {
        const pause = byId('pauseMenu');
        if (pause && pause.open) return 'pause';

        const menu = byId('menu');
        if (menu && !menu.hidden) return 'menu';

        const hud = byId('hud');
        if (hud && !hud.hidden) return 'playing';

        const hideHint = byId('hideControls');
        if (hideHint && !hideHint.hidden) return 'hide';

        const selection = byId('selection');
        if (selection && !selection.hidden) {
            // 游戏在“零食柜 / 藏粮”阶段会把 #walkControls 隐藏，
            // 用它来判断能不能走动（比 #lockerExit 更早、没有动画空档）。
            const walkHint = byId('walkControls');
            if (walkHint && walkHint.hidden) return 'locker';
            return 'explore';
        }

        const locker = byId('lockerExit');
        if (locker && !locker.hidden) return 'locker';

        return 'idle';
    }

    function setShown(node, shown) {
        node.style.visibility = shown ? 'visible' : 'hidden';
        node.style.pointerEvents = shown ? 'auto' : 'none';
    }

    let mode = '';

    function applyMode(next) {
        if (next === mode) return;
        mode = next;

        setShown(moveZone, next === 'explore' && !HIDE_STICK_IN_EXPLORE);   // 默认只有走动阶段显示左摇杆
        setShown(pad, next === 'playing');        // 只有偷吃阶段显示按钮

        lookEnabled = next === 'explore' || next === 'hide';

        if (next !== 'explore') setMove(null);
        if (next !== 'playing') releasePadKeys();

        if (!lookEnabled) {
            if (drag && drag.started) endDrag(drag.x0, drag.y0);
            drag = null;
        }
    }

    applyMode(detectMode());
    window.setInterval(function () { applyMode(detectMode()); }, 120);

    /* ---------- 7. 失焦 / 切后台复位 ---------- */
    function resetAll() {
        setMove(null);
        releasePadKeys();
        if (drag && drag.started) endDrag(drag.x0, drag.y0);
        drag = null;
    }

    window.addEventListener('blur', resetAll);
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) resetAll();
    });

    /* ---------- 8. 调试面板（?debug=1） ---------- */
    if (params.has('debug')) {
        const box = document.createElement('div');
        box.id = 'mobile-debug';
        box.style.cssText = 'position:fixed;left:18px;bottom:182px;z-index:10000;color:#ffe479;' +
            'background:#000000cc;padding:6px 8px;border-radius:6px;font:12px/1.5 monospace;' +
            'pointer-events:none;white-space:pre;';
        document.body.appendChild(box);

        window.setInterval(function () {
            box.textContent =
                '阶段 ' + mode +
                '\n前 ' + window.mobileMove.forward.toFixed(2) +
                '  右 ' + window.mobileMove.sideways.toFixed(2) +
                '\n按键 ' + (Array.from(heldKeys).join(', ') || '-');
        }, 150);
    }

    console.log('手机端触屏控制已加载');
})();
