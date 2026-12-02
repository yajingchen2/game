/* ============================================================
 * 手机端触屏控制（预览版）—— 《教室偷吃比赛》
 *
 * 左摇杆：移动（只在“选食物 / 选座位”走动阶段出现）
 * 右半屏：手指在空白处滑动 = 转视角
 * 右上角：食物进度（竖排，前面带零食图片）
 * 右下角：偷吃阶段的圆形按钮组
 *
 * 只做“输入转换 + 界面样式”，不改动游戏玩法逻辑。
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

    const DEAD_ZONE = 0.2;
    const LOOK_ZONE_START = 0.45;
    const LOOK_THRESHOLD = 10;

    /* ---------- 1. 样式 ---------- */
    const style = document.createElement('style');
    style.textContent = [
        /* 左摇杆 */
        '#joystick-zone{position:fixed;left:18px;bottom:22px;width:150px;height:150px;z-index:9999;touch-action:none;}',

        /* 食物进度：右上角竖排 */
        '#foodSlots{position:fixed!important;top:84px!important;right:10px!important;left:auto!important;',
        'bottom:auto!important;transform:none!important;width:172px!important;max-width:none!important;',
        'display:flex!important;flex-direction:column!important;gap:6px!important;z-index:9000;}',
        '#foodSlots .foodSlot{position:relative!important;flex:none!important;width:auto!important;min-width:0!important;',
        'display:grid!important;grid-template-columns:42px 1fr;grid-template-rows:auto auto;',
        'column-gap:6px;row-gap:2px;align-items:center;padding:6px 8px!important;',
        'border-radius:10px!important;background:rgba(13,22,33,.9)!important;',
        'border:1px solid rgba(255,255,255,.14)!important;font-size:10px!important;}',
        '#foodSlots .foodSlot.active{border-color:#ffda8b!important;box-shadow:0 0 10px rgba(255,218,139,.25)!important;}',
        '#foodSlots .foodSlot.done{opacity:.5!important;}',
        '#foodSlots .foodSlot img{grid-row:1 / span 2;width:42px;height:42px;object-fit:contain;display:block;}',
        '#foodSlots .foodSlot strong{grid-column:2;font-size:11px!important;font-weight:600;line-height:1.15;',
        'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
        '#foodSlots .foodSlot small{display:none!important;}',
        '#foodSlots .foodSlot progress{grid-column:2;width:calc(100% - 30px)!important;height:6px!important;margin:0!important;}',
        '#foodSlots .foodSlot span{position:absolute;right:8px;bottom:7px;font-size:10px;opacity:.85;}',

        /* 右下角圆形按钮 */
        '#action-pad{position:fixed;inset:0;z-index:9999;pointer-events:none;}',
        '#action-pad button{position:absolute;padding:0;margin:0;border-radius:50%;',
        'border:1px solid rgba(255,255,255,.32);background:rgba(20,33,48,.93);color:#f2f6fa;',
        'display:flex;flex-direction:column;align-items:center;justify-content:center;',
        'font-family:inherit;touch-action:none;user-select:none;-webkit-user-select:none;',
        '-webkit-tap-highlight-color:transparent;pointer-events:auto;}',
        '#action-pad button .g{font-size:15px;line-height:1;}',
        '#action-pad button .t{font-size:8px;line-height:1.1;opacity:.85;margin-top:1px;}',
        '#action-pad button.eat{background:rgba(198,68,44,.95);border-color:rgba(255,255,255,.55);}',
        '#action-pad button.book{background:rgba(32,70,122,.95);border-color:rgba(255,255,255,.4);}',
        '#action-pad button.active{transform:scale(.93);filter:brightness(1.35);}',

        /* 手机上隐藏键盘提示 */
        '@media (hover:none),(pointer:coarse){#walkControls,#hud .controlsHint{display:none;}}'
    ].join('');
    (document.head || document.body).appendChild(style);

    /* ---------- 2. 键盘事件桥 ---------- */
    const heldKeys = new Set();

    function makeKeyEvent(type, code) {
        const event = new KeyboardEvent(type, { code: code, key: code, bubbles: true, cancelable: true });
        if (!event.code) {
            try { Object.defineProperty(event, 'code', { get: function () { return code; } }); } catch (e) { /* 忽略 */ }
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

    window.setInterval(function () {
        heldKeys.forEach(function (code) { window.dispatchEvent(makeKeyEvent('keydown', code)); });
    }, 150);

    /* ---------- 3. 左摇杆 ---------- */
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
        zone: moveZone, mode: 'static', position: { left: '50%', top: '50%' },
        size: 130, color: 'white', restOpacity: 0.45, fadeTime: 120
    });

    moveStick.on('move', function (event) {
        setMove(event && event.data ? event.data.vector : null);
    });
    moveStick.on('end', function () { setMove(null); });

    /* ---------- 4. 右半屏滑动 = 转视角 ---------- */
    let lookEnabled = false;
    let drag = null;
    let blockClickUntil = 0;
    let lastTouchAt = 0;

    function findTouch(list, id) {
        if (!list) return null;
        for (let i = 0; i < list.length; i += 1) if (list[i].identifier === id) return list[i];
        return null;
    }

    function inControls(target) {
        return !!(target && target.closest &&
            target.closest('#joystick-zone, #action-pad, button, dialog, #mobile-debug'));
    }

    function synthMouse(type, target, x, y, buttons) {
        const event = new MouseEvent(type, {
            bubbles: true, cancelable: true, view: window,
            clientX: x, clientY: y, button: 2, buttons: buttons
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
        drag = { id: touch.identifier, x0: touch.clientX, y0: touch.clientY, started: false };
    }, { capture: true, passive: true });

    document.addEventListener('touchmove', function (e) {
        if (!drag) return;
        const touch = findTouch(e.changedTouches, drag.id);
        if (!touch) return;
        if (!drag.started) {
            if (Math.hypot(touch.clientX - drag.x0, touch.clientY - drag.y0) < LOOK_THRESHOLD) return;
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

    document.addEventListener('click', function (e) {
        if (Date.now() > blockClickUntil) return;
        if (e.target && e.target.closest && e.target.closest('button')) return;
        e.stopPropagation();
        e.preventDefault();
    }, true);

    document.addEventListener('mousedown', function (e) {
        if (e.__mobileLook) return;
        if (Date.now() - lastTouchAt > 900) return;
        e.stopPropagation();
    }, true);

    /* ---------- 5. 右下角按钮 ---------- */
    const BTN = [
        { code: 'ArrowLeft', glyph: '↺', text: '左转', d: 44, right: 150, bottom: 104 },
        { code: 'ArrowRight', glyph: '↻', text: '右转', d: 44, right: 86, bottom: 128 },
        { code: 'KeyR', glyph: 'R', text: '讲台', d: 40, right: 140, bottom: 156 },
        { code: 'ShiftLeft', glyph: '⇧', text: '举书', d: 56, right: 88, bottom: 58, cls: 'book' },
        { code: 'Digit1', glyph: '1', text: '食物', d: 38, right: 230, bottom: 10 },
        { code: 'Digit2', glyph: '2', text: '食物', d: 38, right: 190, bottom: 10 },
        { code: 'Digit3', glyph: '3', text: '食物', d: 38, right: 150, bottom: 10 },
        { code: 'Space', glyph: '吃', text: '偷吃', d: 78, right: 10, bottom: 10, cls: 'eat' }
    ];

    const pad = document.createElement('div');
    pad.id = 'action-pad';

    BTN.forEach(function (cfg) {
        const btn = document.createElement('button');
        btn.type = 'button';
        if (cfg.cls) btn.className = cfg.cls;
        btn.setAttribute('aria-label', cfg.text);
        btn.style.width = cfg.d + 'px';
        btn.style.height = cfg.d + 'px';
        btn.style.right = cfg.right + 'px';
        btn.style.bottom = cfg.bottom + 'px';

        // 想换成图片图标：给按钮加 icon: './icons/xxx.png' 即可（当前用文字占位）
        if (cfg.icon) {
            const img = document.createElement('img');
            img.src = cfg.icon;
            img.alt = cfg.text;
            img.style.width = Math.round(cfg.d * 0.46) + 'px';
            img.style.height = Math.round(cfg.d * 0.46) + 'px';
            img.style.objectFit = 'contain';
            img.style.pointerEvents = 'none';
            btn.appendChild(img);
        } else {
            const glyph = document.createElement('span');
            glyph.className = 'g';
            glyph.textContent = cfg.glyph;
            glyph.style.fontSize = Math.round(cfg.d * 0.36) + 'px';
            btn.appendChild(glyph);
        }

        const label = document.createElement('span');
        label.className = 't';
        label.textContent = cfg.text;
        label.style.fontSize = Math.max(8, Math.round(cfg.d * 0.17)) + 'px';

        btn.appendChild(label);

        let down = false;

        function start(e) {
            if (e.cancelable) e.preventDefault();
            if (down) return;
            down = true;
            btn.classList.add('active');
            if (cfg.code === 'KeyR' || cfg.code.indexOf('Digit') === 0) tapKey(cfg.code);
            else pressKey(cfg.code);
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
        const list = pad.querySelectorAll('button');
        for (let i = 0; i < list.length; i += 1) list[i].classList.remove('active');
    }

    /* ---------- 6. 给食物卡片补上零食图片 ---------- */
    const FOOD_IDS = {
        '巧克力曲奇': 0, '草莓甜甜圈': 1, '软糖': 2, '泡面': 3, '蓝色果冻': 4,
        '袋装薯片': 5, '珍珠奶茶': 6, '易拉罐汽水': 7, '辣条': 8
    };

    let snackImages = null;
    try {
        const el = document.getElementById('snackImageData');
        if (el) snackImages = JSON.parse(el.textContent);
    } catch (e) {
        console.warn('读取零食图片失败', e);
    }

    function decorateCards() {
        const slots = document.getElementById('foodSlots');
        if (!slots || !snackImages) return;
        const cards = slots.querySelectorAll('.foodSlot');
        for (let i = 0; i < cards.length; i += 1) {
            const card = cards[i];
            if (card.querySelector('img')) continue;
            const strong = card.querySelector('strong');
            if (!strong) continue;
            const name = strong.textContent.replace(/^\s*\d+\s*·\s*/, '').trim();
            const id = FOOD_IDS[name];
            if (id === undefined || !snackImages[id]) continue;
            const img = document.createElement('img');
            img.src = snackImages[id];
            img.alt = name;
            card.insertBefore(img, card.firstChild);
        }
    }

    const slotsEl = document.getElementById('foodSlots');
    if (slotsEl && window.MutationObserver) {
        new MutationObserver(decorateCards).observe(slotsEl, { childList: true });
    }

    /* ---------- 7. 按阶段显示 / 隐藏 ---------- */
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

        setShown(moveZone, next === 'explore');
        setShown(pad, next === 'playing');
        lookEnabled = next === 'explore' || next === 'hide';

        if (next !== 'explore') setMove(null);
        if (next !== 'playing') releasePadKeys();
        if (!lookEnabled) {
            if (drag && drag.started) endDrag(drag.x0, drag.y0);
            drag = null;
        }
        if (next === 'playing') decorateCards();
    }

    applyMode(detectMode());
    window.setInterval(function () { applyMode(detectMode()); decorateCards(); }, 120);

    /* ---------- 8. 失焦复位 ---------- */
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

    console.log('手机端触屏控制（预览版）已加载');
})();
