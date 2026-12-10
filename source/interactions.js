import peekerSvg from "../assets/MilkyFrogPeeker.svg" with {type: "text"};
import {createTodayReader, shelfReadContract} from "./host.js";
import {blinkScale, eyeTarget, IdleClock, mixLook, nextBlink, phrase, thinkingLook, TIMING} from "./interaction-state.js";
import {dismissBubble, mountFrog, setBlink, setDailyMood, showBubble, squish} from "./frog.js";
import {svgNode, visible} from "./svg.js";

const THINKING_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 18" fill="none"><circle cx="9" cy="9" r="7" fill="#98C57B" stroke="#232B18" stroke-width="2"/><circle cx="27" cy="9" r="7" fill="#98C57B" stroke="#232B18" stroke-width="2"/><g class="frog-pupils"><circle cx="9" cy="9" r="3" fill="#181818"/><circle cx="27" cy="9" r="3" fill="#181818"/></g></svg>';
const LAYOUT_TARGETS = "[data-shelf-mascot], .milky-frog-peeker-zone, .agent-conversation-view, [data-workbench-titlebar], [data-rail], [data-editor-group], [data-editor-group-head]";
const STATUS_TARGETS = "[data-status-phase], .acv-message__head, .acv-message, [data-agent-composer]";

function activeFrog(doc) {
    const book = [...doc.querySelectorAll("[data-shelf-mascot]")].find(visible);
    if (book !== undefined) return {host: book, kind: "book"};
    const candidates = [...doc.querySelectorAll(".milky-frog-peeker-zone")].filter(visible);
    const host = candidates.find((node) => node.closest("[data-editor-group-active]") !== null) ?? candidates[0];
    return host === undefined ? null : {host, kind: "peeker"};
}

function busyTarget(doc) {
    for (const view of doc.querySelectorAll(".agent-conversation-view")) {
        if (!visible(view)) continue;
        const phase = view.querySelector('[data-status-phase]:not([data-tone="wait"])');
        const phaseSpins = phase?.querySelector('[role="status"] .animate-spin') !== null && phase !== null;
        const message = view.querySelector('.acv-message[data-role="assistant"][data-status="running"]');
        if (message === null && !phaseSpins) continue;
        // 优先放在底部同一状态行，缺少状态行时才用消息头；不覆盖原模型、工具或等待文字。
        const anchor = phaseSpins ? phase : message?.querySelector('.acv-message__head > [role="status"]');
        if (anchor !== null && anchor !== undefined) return anchor;
    }
    return null;
}

/** 只对可见对象做原生 DOM/SVG 更新；不渲染 Vue 组件、不读编辑正文。 */
export function installInteractions(doc, remote) {
    const win = doc.defaultView;
    const root = doc.documentElement;
    const cancelled = new AbortController();
    const idle = new IdleClock();
    const now = () => win.performance.now();
    let focused = doc.hasFocus();
    let stopped = false;
    let frame = 0;
    let syncPending = true;
    let deadline = 0;
    let record = null;
    let pointer = null;
    let pointerDirty = false;
    let typing = false;
    let nudged = false;
    let today = null;
    let thinking = null;
    let thinkingAnchor = null;
    let thinkingSince = 0;
    let edge = null;
    let chapter = null;
    let suspendedAt = null;
    const awake = () => focused && doc.visibilityState !== "hidden";
    const todayReader = createTodayReader(remote.use(shelfReadContract), (value) => {
        today = value;
        if (record?.kind === "book") setDailyMood(record, today, new Date());
    }, cancelled.signal);

    function scheduleFrame() { if (frame === 0 && !stopped && awake()) frame = win.requestAnimationFrame(tick); }
    function requestSync() { syncPending = true; scheduleFrame(); }
    function targetLook(target, at = now()) {
        if (record === null || record.paused) return;
        record.from = mixLook(record.from, record.target, at - record.lookAt);
        record.target = target; record.lookAt = at; scheduleFrame();
    }
    function followPointer(at) {
        if (record === null || pointer === null || typing) return;
        const bounds = record.svg.getBoundingClientRect();
        targetLook(eyeTarget(pointer.x - bounds.left - bounds.width / 2, pointer.y - bounds.top - bounds.height * .35), at);
    }
    function tapped(frog) {
        if (!awake()) return;
        if (!frog.paused) squish(frog);
        showBubble(frog, phrase("click", today, new Date()), TIMING.bubble);
    }
    function dropRecord() {
        record?.dispose(); record = null; typing = false; nudged = false; chapter = null;
        idle.pause(now()); idle.reset(now()); todayReader.pause();
    }
    function setPhase(phase) {
        if (record?.kind !== "peeker" || record.host.getAttribute("data-frog-phase") === phase) return;
        record.host.setAttribute("data-frog-phase", phase);
    }
    function updateIdle() {
        if (record?.kind !== "peeker" || !awake()) return;
        setPhase(idle.phase(now()));
        if (!nudged && idle.value(now()) >= TIMING.nudge) {
            nudged = true;
            showBubble(record, phrase("idle", today, new Date()), TIMING.nudgeBubble);
        }
    }
    function armDeadline() {
        win.clearTimeout(deadline); deadline = 0;
        if (!awake() || record === null) return;
        const delays = [];
        if (record.kind === "peeker") {
            const next = idle.next(now());
            if (next !== null) delays.push(next);
        } else {
            if (!record.paused && record.blinkAt === null) delays.push(Math.max(0, record.nextBlink - now()));
            // 只对 02:00 / 05:00 的本地时刻设一次边界计时，不轮询时钟或书架。
            const date = new Date();
            const boundary = new Date(date);
            if (date.getHours() < 2) boundary.setHours(2, 0, 0, 0);
            else if (date.getHours() < 5) boundary.setHours(5, 0, 0, 0);
            else { boundary.setDate(boundary.getDate() + 1); boundary.setHours(2, 0, 0, 0); }
            delays.push(boundary.getTime() - date.getTime());
        }
        if (delays.length > 0) deadline = win.setTimeout(() => {
            deadline = 0;
            if (record?.kind === "book") {
                setDailyMood(record, today, new Date());
                if (!record.paused && record.blinkAt === null && now() >= record.nextBlink) record.blinkAt = now();
            }
            updateIdle(); scheduleFrame(); armDeadline();
        }, Math.max(1, Math.min(...delays)));
    }
    function syncThinking() {
        const anchor = busyTarget(doc);
        if (anchor === thinkingAnchor && thinking?.isConnected) return;
        thinking?.remove(); thinking = null; thinkingAnchor = anchor;
        if (anchor === null) return;
        thinking = doc.createElement("span");
        thinking.className = "milky-frog-thinking";
        thinking.setAttribute("data-milky-frog-thinking", "");
        thinking.append(svgNode(doc, THINKING_SVG));
        const text = doc.createElement("span"); text.textContent = "奶蛙思考中…"; thinking.append(text);
        anchor.after(thinking);
        thinkingSince = now();
    }
    function explorerEntry() {
        return doc.querySelector('[data-rail="sidebar"] [data-tool-view="nbook.explorer"]')
            ?? doc.querySelector('[data-rail="sidebar"] [data-tool-entry="nbook.workbench.project"]');
    }
    function mayExpand() {
        const toggle = doc.querySelector('[data-titlebar-layout="sidebar"]');
        const entry = explorerEntry();
        return win.innerWidth >= 1_100 && toggle?.getAttribute("aria-pressed") === "false" && !toggle.disabled
            && entry !== null && !entry.disabled && visible(entry);
    }
    function syncEdge() {
        if (!mayExpand()) { edge?.remove(); edge = null; return; }
        if (edge !== null) return;
        edge = doc.createElement("button");
        edge.type = "button"; edge.className = "milky-frog-edge";
        edge.setAttribute("data-milky-frog-edge", "");
        edge.title = "展开资源管理器"; edge.setAttribute("aria-label", "展开资源管理器");
        edge.append(svgNode(doc, peekerSvg));
        edge.addEventListener("pointerdown", (event) => event.preventDefault());
        edge.addEventListener("click", () => {
            // 点击时再次核对：它是展开入口，任何已经打开的侧栏都不能被这里关掉。
            if (!mayExpand()) return;
            const entry = explorerEntry();
            const target = entry.getAttribute("aria-pressed") === "true" ? doc.querySelector('[data-titlebar-layout="sidebar"]') : entry;
            target.click(); requestSync();
        });
        doc.querySelector(".workbench-shell")?.append(edge);
    }
    function reconcile() {
        syncPending = false;
        const candidate = activeFrog(doc);
        if (candidate?.host !== record?.host || candidate?.kind !== record?.kind) {
            dropRecord();
            if (candidate !== null) {
                record = mountFrog(doc, candidate.host, candidate.kind, tapped, awake, armDeadline);
                if (record?.kind === "book") {
                    setDailyMood(record, today, new Date()); todayReader.request();
                } else if (record !== null) {
                    setPhase("rest"); idle.resume(now());
                }
                pointerDirty = pointer !== null;
            }
        }
        if (record?.kind === "peeker") {
            const group = record.host.closest("[data-editor-group]")?.getAttribute("data-editor-group");
            const head = [...doc.querySelectorAll("[data-editor-group-head]")].find((node) => node.getAttribute("data-editor-group-head") === group);
            const selected = head?.querySelector('[data-editor-tab][aria-selected="true"]');
            const key = selected?.getAttribute("data-editor-tab") ?? record.host.closest(".markdown-control-root")?.querySelector("[data-editor-prose]")?.getAttribute("aria-label") ?? null;
            if (chapter !== key) { chapter = key; resetIdle(); }
        }
        syncThinking(); syncEdge(); updateIdle(); armDeadline();
    }
    function tick(at) {
        frame = 0;
        if (stopped || !awake()) return;
        if (syncPending) reconcile();
        if (pointerDirty && !typing) { pointerDirty = false; followPointer(at); }
        let continues = thinking !== null;
        if (record !== null && !record.paused) {
            const next = mixLook(record.from, record.target, at - record.lookAt);
            if (next.x !== record.look.x || next.y !== record.look.y) {
                record.look = next;
                record.pupils.setAttribute("transform", `translate(${next.x.toFixed(3)} ${next.y.toFixed(3)})`);
            }
            continues ||= at - record.lookAt < TIMING.look;
            if (record.kind === "book") {
                if (record.blinkAt === null && at >= record.nextBlink) record.blinkAt = at;
                if (record.blinkAt !== null) {
                    setBlink(record, blinkScale(at - record.blinkAt));
                    if (at - record.blinkAt >= TIMING.blinkDown + TIMING.blinkUp) {
                        record.blinkAt = null; record.nextBlink = at + nextBlink(false); armDeadline();
                    } else continues = true;
                }
            }
        }
        if (thinking !== null) {
            const look = thinkingLook(at - thinkingSince);
            thinking.querySelector(".frog-pupils").setAttribute("transform", `translate(${look.x.toFixed(3)} ${look.y.toFixed(3)})`);
        }
        if (continues) scheduleFrame();
    }
    function onPointer(event) {
        if (!awake()) return;
        pointer = {x: event.clientX, y: event.clientY}; pointerDirty = true;
        typing = false;
        if (record !== null) win.clearTimeout(record.typingTimer);
        scheduleFrame();
    }
    function resetIdle() {
        idle.reset(now()); nudged = false;
        if (record?.kind === "peeker") { dismissBubble(record); setPhase("rest"); armDeadline(); }
    }
    function onInput(event) {
        if (!awake() || record === null) return;
        const target = event.target instanceof win.Element ? event.target : null;
        if (record.kind === "peeker") {
            const prose = target?.closest("[data-editor-prose]");
            if (prose === null || prose === undefined || prose.closest(".markdown-control-root") !== record.host.closest(".markdown-control-root")) return;
            resetIdle();
        }
        const input = event.target instanceof win.Element ? event.target.closest('input, textarea, [contenteditable="true"]') : null;
        if (record === null || input === null) return;
        typing = true; targetLook({x: -2.5, y: 0});
        win.clearTimeout(record.typingTimer);
        record.typingTimer = win.setTimeout(() => { typing = false; pointerDirty = pointer !== null; scheduleFrame(); }, 800);
    }
    function pause() {
        if (suspendedAt === null) suspendedAt = now();
        idle.pause(now()); todayReader.pause();
        win.clearTimeout(deadline); deadline = 0;
        win.cancelAnimationFrame(frame); frame = 0;
        if (record !== null) {
            dismissBubble(record); win.clearTimeout(record.typingTimer); typing = false;
            if (record.animation?.playState === "running") record.animation.pause();
            const head = record.svg.querySelector(".frog-peek-head");
            if (typeof head?.getAnimations === "function") {
                record.transitions = head.getAnimations().filter((animation) => animation.playState === "running");
                for (const animation of record.transitions) animation.pause();
            }
        }
    }
    function onFocus() {
        focused = true;
        if (awake()) {
            if (suspendedAt !== null) {
                const slept = now() - suspendedAt; suspendedAt = null;
                if (record !== null) {
                    record.lookAt += slept; record.nextBlink += slept;
                    if (record.blinkAt !== null) record.blinkAt += slept;
                }
                thinkingSince += slept;
            }
            if (record?.kind === "peeker") idle.resume(now());
            if (record?.kind === "book") todayReader.request();
            if (record?.animation?.playState === "paused") record.animation.play();
            if (record !== null) {
                for (const animation of record.transitions) if (animation.playState === "paused") animation.play();
                record.transitions = [];
            }
            pointerDirty = pointer !== null;
            requestSync();
        }
    }
    function onBlur() { focused = false; pause(); }
    function onVisibility() {
        if (doc.visibilityState === "hidden") pause();
        else { focused = doc.hasFocus(); if (focused) onFocus(); }
    }
    function changed(records) {
        let sync = false;
        for (const mutation of records) {
            const target = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
            if (target?.closest("[data-shelf-stats]") && record?.kind === "book" && awake()) todayReader.request();
            if (target?.closest(`[data-shelf-mascot], ${STATUS_TARGETS}, [data-rail], [data-workbench-titlebar], [data-editor-group-head]`)
                || target?.matches(".milky-frog-peeker-zone, [data-editor-group], [data-editor-prose]")) sync = true;
            if ([...mutation.addedNodes, ...mutation.removedNodes].some((node) => node.nodeType === 1 && (node.matches(`${LAYOUT_TARGETS}, ${STATUS_TARGETS}`) || node.querySelector(`${LAYOUT_TARGETS}, ${STATUS_TARGETS}`)))) sync = true;
        }
        if (sync) requestSync();
    }
    const observer = new win.MutationObserver(changed);
    observer.observe(doc.body, {subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ["aria-pressed", "aria-selected", "aria-label", "hidden", "data-status", "data-editor-group-active", "state", "paused"]});
    root.setAttribute("data-milky-frog-dynamic", "");
    doc.addEventListener("pointermove", onPointer, {passive: true});
    doc.addEventListener("keydown", onInput, {passive: true, capture: true});
    doc.addEventListener("input", onInput, {passive: true, capture: true});
    doc.addEventListener("scroll", requestSync, {passive: true, capture: true});
    doc.addEventListener("visibilitychange", onVisibility);
    win.addEventListener("focus", onFocus); win.addEventListener("blur", onBlur);
    win.addEventListener("resize", requestSync, {passive: true});
    requestSync();
    return () => {
        stopped = true; cancelled.abort(); observer.disconnect(); pause(); dropRecord();
        thinking?.remove(); edge?.remove(); root.removeAttribute("data-milky-frog-dynamic");
        doc.removeEventListener("pointermove", onPointer);
        doc.removeEventListener("keydown", onInput, true); doc.removeEventListener("input", onInput, true);
        doc.removeEventListener("scroll", requestSync, true); doc.removeEventListener("visibilitychange", onVisibility);
        win.removeEventListener("focus", onFocus); win.removeEventListener("blur", onBlur); win.removeEventListener("resize", requestSync);
    };
}
