import bookSvg from "../assets/MilkyFrogBookBadge.svg" with {type: "text"};
import {ClickBurst, dailyMood, MELT, nextBlink, SQUISH, TIMING} from "./interaction-state.js";
import {svgNode} from "./svg.js";

/** 交互只在 SVG 的 frog-hit 路径命中；徽章空白仍留给宿主原有星璃入口。 */
export function mountFrog(doc, host, kind, tapped, awake = () => true, blinkFinished = () => {}) {
    const win = doc.defaultView;
    const svg = kind === "book" ? svgNode(doc, bookSvg) : host.querySelector(":scope > svg");
    if (svg === null) return null;
    const button = doc.createElement("button");
    button.type = "button";
    button.className = `milky-frog-figure milky-frog-figure--${kind}`;
    button.setAttribute("aria-label", "摸摸奶蛙");
    button.setAttribute("data-milky-frog-figure", kind);
    if (kind === "book") host.append(button);
    else svg.replaceWith(button);
    button.append(svg);
    host.setAttribute("data-milky-frog-live", "");

    const record = {
        kind, host, button, svg,
        pupils: svg.querySelector(".frog-pupils"),
        pupilLeft: svg.querySelector(".frog-pupil-left"), pupilRight: svg.querySelector(".frog-pupil-right"),
        eyes: svg.querySelector(".frog-eyes"),
        squish: svg.querySelector(".frog-squish"),
        lookSpace: svg.querySelector(kind === "book" ? ".frog-squish" : ".frog-peek-head"), headUntil: 0,
        look: {x: 0, y: 0}, from: {x: 0, y: 0}, target: {x: 0, y: 0}, lookAt: 0,
        cross: 0, fromCross: 0, targetCross: 0, burst: new ClickBurst(), meltTimer: 0, milestoneTimer: 0, today: null,
        blinkAt: null, nextBlink: win.performance.now() + nextBlink(true), mirrorScale: 1,
        bubble: null, bubbleTimer: 0, bubbleAnimation: null, animation: null, transitions: [], typingTimer: 0,
        official: kind === "book" ? host.querySelector("neurobook-mood, [data-mood]") : null,
        paused: false,
    };
    const onPointerDown = (event) => {
        // preventDefault 只用于这个自有彩蛋，原编辑焦点与选区都留在宿主。
        event.preventDefault();
        event.stopPropagation();
    };
    const onClick = (event) => { event.stopPropagation(); tapped(record); };
    button.addEventListener("pointerdown", onPointerDown);
    button.addEventListener("click", onClick);

    function hostMood() {
        const state = record.official?.getAttribute("state") ?? record.official?.getAttribute("data-mood") ?? "idle";
        button.setAttribute("data-host-mood", state);
        record.paused = record.official?.hasAttribute("paused") ?? false;
    }
    hostMood();
    record.official?.addEventListener("statechange", hostMood);
    const stateObserver = new win.MutationObserver(hostMood);
    if (record.official !== null) stateObserver.observe(record.official, {attributes: true, attributeFilter: ["state", "paused", "data-mood"]});

    // 官方成品的 shadowRoot 是公开的 open 模式。只读其眼皮 scale，保留原状态和动画，不改成品节点。
    const officialEye = record.official?.shadowRoot?.querySelector(".eye") ?? null;
    const blinkObserver = new win.MutationObserver(() => {
        const scale = officialEye?.getAttribute("transform")?.match(/scale\(1\s+([\d.]+)\)/u);
        if (scale === undefined || scale === null || record.paused || !awake()) return;
        const value = Number(scale[1]);
        if (value === record.mirrorScale) return;
        const previous = record.mirrorScale;
        record.mirrorScale = value;
        if (value < .99) { record.blinkAt = null; record.nextBlink = win.performance.now() + nextBlink(false); }
        else if (previous < .99) blinkFinished();
        setBlink(record, value);
    });
    if (officialEye !== null) blinkObserver.observe(officialEye, {attributes: true, attributeFilter: ["transform"]});

    record.dispose = () => {
        blinkObserver.disconnect(); stateObserver.disconnect();
        record.official?.removeEventListener("statechange", hostMood);
        button.removeEventListener("pointerdown", onPointerDown);
        button.removeEventListener("click", onClick);
        win.clearTimeout(record.typingTimer);
        win.clearTimeout(record.meltTimer); win.clearTimeout(record.milestoneTimer);
        dismissBubble(record);
        record.animation?.cancel();
        for (const animation of record.transitions) animation.cancel();
        record.pupils?.removeAttribute("transform");
        record.pupilLeft?.removeAttribute("transform"); record.pupilRight?.removeAttribute("transform");
        record.eyes?.removeAttribute("transform");
        record.squish.style.removeProperty("transform");
        if (record.squish.style.length === 0) record.squish.removeAttribute("style");
        record.button.removeAttribute("data-frog-melted"); record.button.removeAttribute("data-frog-recovering"); record.button.removeAttribute("data-frog-milestone");
        if (kind === "peeker") record.svg.querySelector(".frog-mouth")?.setAttribute("d", "M92 70 H128");
        host.removeAttribute("data-milky-frog-live");
        host.removeAttribute("data-frog-phase");
        if (kind === "book") button.remove();
        else if (button.parentNode !== null) button.replaceWith(svg);
    };
    return record;
}

export function setDailyMood(record, today, date) {
    if (record.kind !== "book") return;
    record.today = today;
    const mood = dailyMood(today, date);
    record.svg.querySelector(".frog-lids").setAttribute("display", mood.zero ? "inline" : "none");
    record.svg.querySelector(".frog-tired").setAttribute("display", mood.night ? "inline" : "none");
    record.svg.querySelector(".frog-mouth").setAttribute("d", mood.smile || record.button.hasAttribute("data-frog-milestone") ? "M114 88 Q128 93 142 88" : "M114 88 H142");
    record.button.setAttribute("data-today-words", today === null ? "unknown" : String(today));
    record.button.setAttribute("data-frog-night", String(mood.night));
}

export function melt(record) {
    const win = record.host.ownerDocument.defaultView;
    record.animation?.cancel();
    record.button.setAttribute("data-frog-melted", "");
    if (typeof record.squish.animate === "function") {
        record.animation = record.squish.animate(MELT.map((frame) => ({...frame})), {duration: TIMING.melt + TIMING.recover, easing: "linear"});
        record.animation.finished.catch(() => {});
    }
    else record.squish.style.transform = "scale(1.36, .52)";
    win.clearTimeout(record.meltTimer);
    record.meltTimer = win.setTimeout(() => {
        record.button.removeAttribute("data-frog-melted"); record.button.setAttribute("data-frog-recovering", "");
        record.squish.style.removeProperty("transform");
        record.meltTimer = win.setTimeout(() => { record.button.removeAttribute("data-frog-recovering"); record.meltTimer = 0; }, TIMING.recover);
    }, TIMING.melt);
}

export function celebrate(record) {
    const win = record.host.ownerDocument.defaultView;
    record.button.setAttribute("data-frog-milestone", "");
    record.svg.querySelector(".frog-mouth")?.setAttribute("d", record.kind === "book" ? "M114 88 Q128 96 142 88" : "M92 70 Q110 81 128 70");
    win.clearTimeout(record.milestoneTimer);
    record.milestoneTimer = win.setTimeout(() => {
        record.button.removeAttribute("data-frog-milestone"); record.milestoneTimer = 0;
        if (record.kind === "book") setDailyMood(record, record.today, new Date());
        else record.svg.querySelector(".frog-mouth")?.setAttribute("d", "M92 70 H128");
    }, TIMING.bubble);
}

export function resetExtras(record) {
    const win = record.host.ownerDocument.defaultView;
    win.clearTimeout(record.meltTimer); win.clearTimeout(record.milestoneTimer);
    record.meltTimer = 0; record.milestoneTimer = 0; record.burst.reset();
    if (record.button.hasAttribute("data-frog-melted") || record.button.hasAttribute("data-frog-recovering")) {
        record.animation?.cancel(); record.squish.style.removeProperty("transform");
    }
    record.button.removeAttribute("data-frog-melted"); record.button.removeAttribute("data-frog-recovering"); record.button.removeAttribute("data-frog-milestone");
    if (record.kind === "book") setDailyMood(record, record.today, new Date());
    else record.svg.querySelector(".frog-mouth")?.setAttribute("d", "M92 70 H128");
}

export function setBlink(record, value) {
    if (record.eyes === null) return;
    const scale = Math.max(.02, Math.min(1, value));
    record.eyes.setAttribute("transform", `translate(0 70) scale(1 ${scale.toFixed(3)}) translate(0 -70)`);
}

export function squish(record) {
    record.animation?.cancel();
    if (typeof record.squish.animate !== "function") return;
    record.animation = record.squish.animate(SQUISH.map((frame) => ({...frame})), {duration: TIMING.squish, easing: "linear"});
    record.animation.finished.catch(() => {});
}

export function dismissBubble(record) {
    record.host.ownerDocument.defaultView.clearTimeout(record.bubbleTimer);
    record.bubble?.remove();
    record.bubbleAnimation?.cancel(); record.bubbleAnimation = null;
    record.bubble = null;
    record.bubbleTimer = 0;
}

export function showBubble(record, text, duration) {
    const doc = record.host.ownerDocument;
    doc.defaultView.clearTimeout(record.bubbleTimer);
    if (record.bubble === null) {
        record.bubble = doc.createElement("span");
        record.bubble.className = `milky-frog-bubble milky-frog-bubble--${record.kind}`;
        record.bubble.setAttribute("role", "status");
        record.bubble.setAttribute("aria-live", "polite");
        record.bubble.setAttribute("data-milky-frog-bubble", "");
        record.host.append(record.bubble);
    }
    record.bubble.textContent = text;
    record.bubbleAnimation?.cancel();
    if (typeof record.bubble.animate === "function") {
        record.bubbleAnimation = record.bubble.animate([
            {opacity: 1, offset: 0}, {opacity: 1, offset: 1 - TIMING.settle / duration}, {opacity: 0, offset: 1},
        ], {duration, easing: "linear", fill: "forwards"});
        // 切档、后台和停用主动 cancel；finished 的 AbortError 不属于产品故障。
        record.bubbleAnimation.finished.catch(() => {});
    }
    record.bubbleTimer = doc.defaultView.setTimeout(() => dismissBubble(record), duration);
}
