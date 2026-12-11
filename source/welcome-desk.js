import {CORD_PULL, DESK, deskHit, frogWords, interactionLevel, laughPose, laughSticker, LEVELS, STICKER_FLOAT, TIMING} from "./interaction-state.js";
import {watchStructure} from "./structure.js";
import {svgNode, visible} from "./svg.js";

const decoded = new WeakMap();
function framesFor(doc, assetBase) {
    let pending = decoded.get(doc);
    if (pending === undefined) {
        pending = Promise.all([1, 2].map(async (number) => {
            const image = new doc.defaultView.Image();
            image.src = new URL(`milky-frog-desk-laugh-${number}.webp`, assetBase).href;
            await image.decode();
            return image;
        }));
        decoded.set(doc, pending);
    }
    return pending;
}

/** 舞台是原 ::after 的同尺寸 flex 子项；热区事件在宿主上，整层不接指针。 */
function mountDesk(doc, host, options) {
    const win = doc.defaultView;
    const caps = LEVELS[interactionLevel(options.level)];
    const stage = doc.createElement("div");
    stage.className = "milky-frog-desk-stage";
    stage.setAttribute("data-milky-frog-desk-stage", ""); stage.setAttribute("aria-hidden", "true");
    const scenery = doc.createElement("div"); scenery.className = "milky-frog-desk-scenery";
    const body = doc.createElement("div"); body.className = "milky-frog-desk-body";
    stage.append(scenery, body);
    const light = svgNode(doc, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DESK.width} ${DESK.height}" fill="none"><path class="milky-frog-desk-light" d="M220 216L270 182L508 342L310 392Z" fill="#FFE69A"/><g class="milky-frog-desk-cord" stroke="#232B18" stroke-width="2" vector-effect="non-scaling-stroke"><path d="M${DESK.cord.x} ${DESK.cord.y}v${DESK.cord.length}"/><circle cx="${DESK.cord.x}" cy="${DESK.cord.y + DESK.cord.length}" r="5" fill="#FDD649"/></g><g class="milky-frog-desk-night-eyes"><g data-desk-eye="left"><circle r="22" fill="#98C57B" stroke="#232B18" stroke-width="5"/><circle r="10" fill="#181818"/></g><g data-desk-eye="right"><circle r="22" fill="#98C57B" stroke="#232B18" stroke-width="5"/><circle r="10" fill="#181818"/></g></g><g class="milky-frog-desk-laugh-marks" stroke="#232B18" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"><path d="M634 112l12-6M637 124l15 1M439 97l-10-8M430 111l-14-2"/><path class="milky-frog-desk-second-marks" d="M646 60l4-9 4 9 9 4-9 4-4 9-4-9-9-4ZM440 39l3-7 3 7 7 3-7 3-3 7-3-7-7-3Z"/></g></svg>`);
    stage.append(light); host.append(stage); host.setAttribute("data-milky-frog-desk-live", "");
    let stopped = false, loaded = false, laughing = false, hot = false, started = 0;
    let laughTimer = 0, touchTimer = 0, bubbleTimer = 0, pointerFrame = 0, celebrationTimer = 0;
    let lampChoice = null, cordAnimation = null, bubble = null, point = null, stickerIndex = 0, beatKey = "";
    let picture = 0, celebrating = false;
    const stickers = new Set();
    const scrollHost = host.closest("[data-editor-page]") ?? host;
    const english = () => doc.documentElement.lang.toLowerCase().startsWith("en");
    const dark = () => doc.documentElement.getAttribute("data-nb-appearance") === "dark";
    const lampOn = () => lampChoice ?? dark();
    const awake = () => doc.visibilityState !== "hidden" && doc.hasFocus();

    function setPicture(number) {
        picture = number;
        stage.setAttribute("data-laugh-frame", String(number));
        for (const image of body.children) image.hidden = Number(image.getAttribute("data-desk-frame")) !== number;
        for (const side of ["left", "right"]) {
            const [x, y] = DESK.eyes[number][side];
            light.querySelector(`[data-desk-eye="${side}"]`).setAttribute("transform", `translate(${x} ${y})`);
        }
    }
    function updateTheme() {
        stage.setAttribute("data-desk-dark", String(dark()));
        stage.setAttribute("data-lamp-on", String(lampOn()));
        stage.toggleAttribute("data-night-eyes", caps.nightEyes && dark() && !lampOn());
        setPicture(picture);
    }
    function dropSticker(record) {
        win.clearTimeout(record.timer); record.animation?.cancel(); record.node.remove(); stickers.delete(record);
    }
    function clearStickers() { for (const record of stickers) dropSticker(record); }
    function emitSticker() {
        if (options.reducedMotion) return;
        while (stickers.size >= 6) dropSticker(stickers.values().next().value);
        const content = laughSticker(stickerIndex++, english());
        const node = doc.createElement("span"); node.className = "milky-frog-desk-sticker"; node.textContent = content.text;
        node.style.left = `${content.left}%`; node.style.top = `${content.top}%`; node.style.rotate = `${content.rotate}deg`;
        stage.append(node);
        const record = {node, timer: 0, animation: null}; stickers.add(record);
        const remove = () => { if (stickers.has(record)) dropSticker(record); };
        if (typeof node.animate === "function") {
            record.animation = node.animate(STICKER_FLOAT.map((frame) => ({...frame})), {duration: TIMING.sticker, easing: "linear"});
            record.animation.finished.then(remove, remove);
        }
        record.timer = win.setTimeout(remove, TIMING.sticker);
    }
    function renderLaugh() {
        laughTimer = 0;
        if (stopped || !laughing || !awake()) return;
        const elapsed = win.performance.now() - started;
        const pose = laughPose(elapsed, options.level, options.reducedMotion);
        setPicture(pose.frame); stage.toggleAttribute("data-laugh-second", pose.second);
        const key = `${pose.beat}/${pose.second}`;
        if (key !== beatKey && pose.second && pose.frame === 2) { beatKey = key; emitSticker(); }
        if (pose.next !== null) laughTimer = win.setTimeout(renderLaugh, pose.next);
    }
    function beginLaugh() {
        if (!loaded || stopped || laughing || !awake()) return;
        laughing = true; started = win.performance.now(); beatKey = "";
        stage.setAttribute("data-desk-laughing", ""); renderLaugh();
    }
    function endLaugh() {
        hot = false; laughing = false;
        win.clearTimeout(laughTimer); win.clearTimeout(touchTimer); laughTimer = 0; touchTimer = 0;
        stage.removeAttribute("data-desk-laughing"); stage.removeAttribute("data-laugh-second");
        clearStickers(); setPicture(celebrating && loaded ? 1 : 0);
    }
    function dismissMessage() {
        win.clearTimeout(bubbleTimer); bubbleTimer = 0; bubble?.remove(); bubble = null;
    }
    function message(text) {
        dismissMessage(); bubble = doc.createElement("span"); bubble.className = "milky-frog-desk-bubble";
        bubble.textContent = text; stage.append(bubble);
        bubbleTimer = win.setTimeout(dismissMessage, TIMING.bubble);
    }
    function interactive(target) { return target instanceof win.Element && target.closest("button, a, input, textarea, select, [role=button], [contenteditable=true]") !== null; }
    function hit(event) { return interactive(event.target) ? null : deskHit(stage.getBoundingClientRect(), event.clientX, event.clientY); }
    function onMove(event) {
        if (event.pointerType === "touch") return;
        point = {target: event.target, clientX: event.clientX, clientY: event.clientY};
        if (interactive(event.target)) { endLaugh(); return; }
        if (pointerFrame === 0) pointerFrame = win.requestAnimationFrame(() => {
            pointerFrame = 0;
            if (stopped || point === null) return;
            if (hit(point) === "frog") { hot = true; beginLaugh(); }
            else endLaugh();
        });
    }
    function onLeave() {
        win.cancelAnimationFrame(pointerFrame); pointerFrame = 0; point = null; endLaugh();
    }
    function onClick(event) {
        if (!awake()) return;
        const target = hit(event);
        if (target === "lamp" && caps.lamp) {
            endLaugh(); lampChoice = !lampOn(); updateTheme();
            cordAnimation?.cancel();
            const cord = light.querySelector(".milky-frog-desk-cord");
            if (!options.reducedMotion && typeof cord.animate === "function") {
                cordAnimation = cord.animate(CORD_PULL.map((frame) => ({...frame})), {duration: TIMING.squish, easing: "ease-out"});
                cordAnimation.finished.catch(() => {});
            }
            if (caps.nightEyes && dark() && !lampOn()) message(frogWords("lamp", {english: english()}));
        } else if (target === "frog") {
            hot = true; beginLaugh(); win.clearTimeout(touchTimer);
            if (event.pointerType === "touch" || win.matchMedia("(hover: none)").matches || host.getBoundingClientRect().width <= 560)
                touchTimer = win.setTimeout(endLaugh, TIMING.touchLaugh);
        }
    }
    function pause() {
        celebrating = false; win.clearTimeout(celebrationTimer); celebrationTimer = 0;
        stage.removeAttribute("data-desk-celebrating"); cordAnimation?.cancel();
        onLeave(); dismissMessage();
    }
    setPicture(0); updateTheme();
    framesFor(doc, options.assetBase).then(async (images) => {
        if (stopped) return;
        const copies = await Promise.all(images.map(async (image) => { const copy = image.cloneNode(); await copy.decode(); return copy; }));
        if (stopped) return;
        copies.forEach((copy, index) => {
            copy.setAttribute("data-desk-frame", String(index + 1)); copy.alt = ""; copy.hidden = true; body.append(copy);
        });
        loaded = true; stage.setAttribute("data-desk-decoded", "");
        if (hot) beginLaugh();
    }).catch(() => { /* 本地素材解码失败时保留原静态插画，不切到空白帧。 */ });
    host.addEventListener("pointermove", onMove, {passive: true});
    host.addEventListener("pointerleave", onLeave, {passive: true});
    host.addEventListener("pointercancel", onLeave, {passive: true});
    host.addEventListener("click", onClick, {passive: true});
    scrollHost.addEventListener("scroll", onLeave, {passive: true});
    return {
        host, stage, updateTheme, pause,
        celebrate(amount) {
            if (!caps.milestones || stopped || !awake()) return;
            celebrating = true; if (!laughing && loaded) setPicture(1);
            stage.setAttribute("data-desk-celebrating", ""); message(frogWords("milestone", {amount, english: english()}));
            win.clearTimeout(celebrationTimer);
            celebrationTimer = win.setTimeout(() => {
                celebrating = false; stage.removeAttribute("data-desk-celebrating"); if (!laughing) setPicture(0);
            }, TIMING.bubble);
        },
        dispose() {
            if (stopped) return;
            stopped = true; pause(); win.clearTimeout(celebrationTimer); cordAnimation?.cancel();
            host.removeEventListener("pointermove", onMove); host.removeEventListener("pointerleave", onLeave);
            host.removeEventListener("pointercancel", onLeave); host.removeEventListener("click", onClick);
            scrollHost.removeEventListener("scroll", onLeave);
            host.removeAttribute("data-milky-frog-desk-live"); stage.remove();
        },
    };
}

export function installWelcomeDesks(doc, options) {
    const level = interactionLevel(options.level);
    if (!LEVELS[level].welcome || typeof options.assetBase !== "string") return {stop() {}, hasVisible: () => false, celebrate() {}};
    const win = doc.defaultView, records = new Map(), measured = new Set();
    let frame = 0, stopped = false;
    function sync() {
        frame = 0;
        if (stopped) return;
        const hosts = new Set(structure.nodes("[data-welcome-page]"));
        for (const [host, record] of records) {
            if (hosts.has(host) && visible(host)) continue;
            record.dispose(); records.delete(host);
        }
        for (const host of hosts) {
            if (records.has(host) || !visible(host)) continue;
            records.set(host, mountDesk(doc, host, {...options, level})); options.onMount?.();
        }
        for (const host of measured) {
            if (hosts.has(host)) continue;
            resize.unobserve(host); measured.delete(host);
        }
        for (const host of hosts) {
            if (measured.has(host)) continue;
            resize.observe(host); measured.add(host);
        }
    }
    function request() { if (!stopped && frame === 0) frame = win.requestAnimationFrame(sync); }
    const resize = new win.ResizeObserver(request);
    const structure = watchStructure(doc, request);
    const theme = new win.MutationObserver(() => { for (const record of records.values()) record.updateTheme(); });
    theme.observe(doc.documentElement, {attributes: true, attributeFilter: ["data-nb-appearance", "lang"]});
    const pause = () => { for (const record of records.values()) record.pause(); };
    win.addEventListener("blur", pause); doc.addEventListener("visibilitychange", pause);
    request();
    return {
        hasVisible: () => records.size > 0,
        celebrate(amount) { records.values().next().value?.celebrate(amount); },
        stop() {
            if (stopped) return;
            stopped = true; structure.stop(); theme.disconnect(); resize.disconnect(); measured.clear(); win.cancelAnimationFrame(frame);
            for (const record of records.values()) record.dispose(); records.clear();
            win.removeEventListener("blur", pause); doc.removeEventListener("visibilitychange", pause);
        },
    };
}
