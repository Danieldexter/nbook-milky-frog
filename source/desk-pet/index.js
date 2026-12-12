const clamp = (n, max) => Math.max(0, Math.min(max, n));

/** 宿主提供独立浮层和角色工厂。action 是可选的相邻操作，不把聊天、设置或编辑器依赖带进来。 */
export function mountDeskPet(track, {character, size, stepSize, action, readingArea}) {
    const doc = track.ownerDocument;
    const win = doc.defaultView;
    const group = doc.createElement("div");
    group.className = "desk-pet";
    const button = character(doc);
    button.type = "button";
    button.classList.add("desk-pet__body");
    group.append(button);
    if (action) group.append(action);
    const now = () => win.performance.now();
    let drag = null;
    // 以左下角为原点，窗口变高时仍能贴着底边走。
    let x = 0, y = 0, maxX = 0, maxY = 0, direction = -1, vertical = 1;
    let lastFrame = 0, restAt = 0, napAt = 0, lastTap = -Infinity;
    let frame = 0, timer = 0, steps = 0;
    let focused = doc.hasFocus(), stopped = false, dragged = false;
    const awake = () => !stopped && !group.hidden && focused && doc.visibilityState !== "hidden";

    function place() {
        group.style.transform = `translate3d(${x.toFixed(2)}px, ${(-y).toFixed(2)}px, 0)`;
        const facing = direction < 0 ? "left" : "right";
        if (button.dataset.facing !== facing) button.dataset.facing = facing;
    }
    function halt() {
        win.cancelAnimationFrame(frame); frame = 0;
        win.clearTimeout(timer); timer = 0;
    }
    function pose(action, duration) {
        halt();
        if (action === "sleep") moveAside(readingArea?.());
        if (button.dataset.action !== action) button.dataset.action = action;
        button.toggleAttribute("data-caption-left", x > maxX / 2);
        if (duration && awake()) timer = win.setTimeout(walk, duration);
    }
    function walk() {
        if (!awake() || drag) return;
        if (now() >= napAt) return pose("sleep");
        if (hovering || group.contains(doc.activeElement)) return pose("watch");
        pose("walk");
        lastFrame = now();
        restAt = lastFrame + 4200 + Math.random() * 2400;
        frame = win.requestAnimationFrame(stride);
    }
    // 迈腿和摆臂交给 CSS，匀速位移只更新一个 transform，不逐帧读取布局。
    function stride(at) {
        frame = 0;
        if (!awake()) return;
        const distance = clamp(at - lastFrame, 64) * .03;
        x = clamp(x + direction * distance, maxX);
        y = clamp(y + vertical * distance * .5, maxY);
        lastFrame = at;
        const wall = x === 0 || x === maxX;
        if (wall) direction = x === 0 ? 1 : -1;
        if (y === 0 || y === maxY) vertical = y === 0 ? 1 : -1;
        place();
        if (at >= napAt) return pose("sleep");
        if (wall || at >= restAt) {
            if (!wall && ++steps % 3 === 2) pose("hop", 580);
            else pose("rest", 1700 + Math.random() * 1300);
        } else frame = win.requestAnimationFrame(stride);
    }
    function cancelDrag() {
        const held = drag;
        drag = null;
        if (held && button.hasPointerCapture(held.id)) button.releasePointerCapture(held.id);
        place();
    }
    button.onpointerdown = (event) => {
        if (!awake() || drag || event.button !== 0 || !event.isPrimary) return;
        event.preventDefault(); event.stopPropagation();
        button.setPointerCapture(event.pointerId);
        drag = {id: event.pointerId, x, y, left: event.clientX, top: event.clientY};
        dragged = false;
        pose("pat");
    };
    button.onpointermove = (event) => {
        if (drag === null || event.pointerId !== drag.id) return;
        const dx = event.clientX - drag.left, dy = event.clientY - drag.top;
        if (!dragged && Math.hypot(dx, dy) < 5) return;
        if (!dragged) { dragged = true; lastTap = -Infinity; pose("carry"); }
        x = clamp(drag.x + dx, maxX);
        y = clamp(drag.y - dy, maxY);
        place();
    };
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        cancelDrag();
        napAt = now() + 45_000;
        if (dragged) {
            direction = x > maxX / 2 ? -1 : 1;
            vertical = y > maxY / 2 ? -1 : 1;
            place(); pose("land", 660);
        } else {
            if (action && event.pointerType === "touch") button.focus({preventScroll: true});
            pose("rest", 650);
        }
    };
    button.onclick = (event) => {
        event.stopPropagation();
        if (!awake() || (dragged && event.detail > 0)) return;
        const laugh = now() - lastTap < 480;
        lastTap = laugh ? -Infinity : now(); napAt = now() + 45_000;
        pose(laugh ? "laugh" : "pat", laugh ? 2000 : 950);
    };
    let hovering = false, wheelDelta = 0;
    // 只接管角色上的组合滚轮，早于宿主在祖先节点处理的字号缩放。
    function onWheel(event) {
        if ((!event.metaKey && !event.ctrlKey) || !button.contains(event.target) || !event.deltaY) return;
        event.preventDefault(); event.stopPropagation();
        if (!awake() || drag) return;
        if (Math.sign(event.deltaY) !== Math.sign(wheelDelta)) wheelDelta = 0;
        wheelDelta += event.deltaY;
        // 与宿主字号的节奏一致：触控板累计 50 个像素换一档，按行或按页的滚轮直接换档。
        if (event.deltaMode === 0 && Math.abs(wheelDelta) < 50) return;
        wheelDelta = 0;
        void stepSize(event.deltaY < 0 ? 1 : -1);
    }
    function watch() {
        if (awake() && !drag && ["walk", "rest"].includes(button.dataset.action)) pose("watch");
    }
    function leave() {
        if (button.dataset.action === "watch") walk();
    }
    group.onpointerenter = (event) => { if (event.pointerType === "mouse") { hovering = true; watch(); } };
    group.onpointerleave = () => { hovering = false; wheelDelta = 0; leave(); };
    group.addEventListener("focusin", watch);
    group.addEventListener("focusout", event => { if (!group.contains(event.relatedTarget)) leave(); });
    // 开始输入或打盹时才测量。两侧都放不下时退到角落，尽量让出中间几行。
    function moveAside(target) {
        if (!target) return;
        const area = target.getBoundingClientRect(), bounds = track.getBoundingClientRect();
        const bottom = bounds.bottom - y;
        if (bottom <= area.top || bottom - size >= area.bottom) return;
        const left = area.left - bounds.left - size, right = area.right - bounds.left;
        if (x <= left || x >= right) return;
        const nearLeft = left >= 0 && (right > maxX || x - left < right - x);
        x = clamp(nearLeft ? left : right, maxX);
        if (left < 0 && right > maxX) y = 0;
        place();
    }
    function writing(avoid) {
        if (!awake() || drag) return;
        if (button.dataset.action !== "read") moveAside(avoid);
        napAt = now() + 45_000;
        pose("read", 3200);
    }
    function fit() {
        if (stopped) return;
        const start = maxX <= 0 || maxY < 0;
        maxX = track.clientWidth - size;
        maxY = track.clientHeight - size;
        group.hidden = maxX <= 0 || maxY < 0;
        if (group.hidden) { halt(); cancelDrag(); return; }
        x = start ? maxX * .16 : clamp(x, maxX);
        y = clamp(y, maxY);
        place(); button.toggleAttribute("data-caption-left", x > maxX / 2);
        if (start) resume();
    }
    function setSize(next) {
        if (stopped || size === next) return;
        // 悬空时以中心缩放，贴底时保留脚底位置，换档不必重启动作。
        x += (size - next) / 2;
        if (y > 0) y += (size - next) / 2;
        size = next;
        track.style.setProperty("--desk-pet-size", `${size}px`);
        fit();
    }
    function resume() {
        focused = doc.hasFocus();
        if (!awake()) { halt(); cancelDrag(); button.dataset.paused = ""; return; }
        delete button.dataset.paused;
        napAt = now() + 45_000;
        walk();
    }
    track.classList.add("desk-pet-track");
    track.style.setProperty("--desk-pet-size", `${size}px`);
    track.append(group);
    const resize = new win.ResizeObserver(fit);
    resize.observe(track);
    fit();
    if (stepSize) doc.addEventListener("wheel", onWheel, {capture: true, passive: false});
    doc.addEventListener("visibilitychange", resume);
    win.addEventListener("blur", resume); win.addEventListener("focus", resume);
    function stop() {
        if (stopped) return;
        stopped = true;
        resize.disconnect(); halt(); cancelDrag(); group.remove(); action?.remove();
        track.style.removeProperty("--desk-pet-size");
        track.classList.remove("desk-pet-track");
        doc.removeEventListener("wheel", onWheel, true);
        doc.removeEventListener("visibilitychange", resume);
        win.removeEventListener("blur", resume); win.removeEventListener("focus", resume);
    }
    return {setSize, writing, stop};
}
