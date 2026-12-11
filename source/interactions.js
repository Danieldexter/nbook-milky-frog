import peekerSvg from "../assets/MilkyFrogPeeker.svg" with {type: "text"};
import {createTodayReader, shelfReadContract} from "./host.js";
import {blinkScale, daydream, frogWords, IdleClock, interactionLevel, LEVELS, localPoint, Milestones, mixLook, nextBlink, pupilLook, thinkingLook, TIMING} from "./interaction-state.js";
import {celebrate, dismissBubble, melt, mountFrog, resetExtras, setBlink, setDailyMood, showBubble, squish} from "./frog.js";
import {svgNode, visible} from "./svg.js";
import {watchStructure} from "./structure.js";
import {installWelcomeDesks} from "./welcome-desk.js";

const THINKING_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 18" fill="none"><circle cx="9" cy="9" r="7" fill="#98C57B" stroke="#232B18" stroke-width="2"/><circle cx="27" cy="9" r="7" fill="#98C57B" stroke="#232B18" stroke-width="2"/><g class="frog-pupils"><circle cx="9" cy="9" r="3" fill="#181818"/><circle cx="27" cy="9" r="3" fill="#181818"/></g></svg>';
function activeFrog(structure) {
    const book = structure.nodes("[data-shelf-mascot]").find(visible);
    if (book !== undefined) return {host: book, kind: "book"};
    const candidates = structure.nodes(".milky-frog-peeker-zone").filter(visible);
    const host = candidates.find((node) => node.closest("[data-editor-group-active]") !== null) ?? candidates[0];
    return host === undefined ? null : {host, kind: "peeker"};
}

function busyTarget(structure) {
    for (const view of structure.nodes(".agent-conversation-view")) {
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
export function installInteractions(doc, remote, options = {}) {
    const win = doc.defaultView;
    const root = doc.documentElement;
    const cancelled = new AbortController();
    const idle = new IdleClock();
    const activity = new IdleClock();
    const level = interactionLevel(options.level), caps = LEVELS[level];
    const milestones = options.milestones ?? new Milestones();
    const english = () => root.lang.toLowerCase().startsWith("en");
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
        const amount = milestones.observe(today);
        if (amount !== null && caps.milestones && awake()) {
            if (record !== null) { celebrate(record); showBubble(record, frogWords("milestone", {amount, english: english()}), TIMING.bubble); }
            else welcome.celebrate(amount);
        }
    }, cancelled.signal);
    const welcome = installWelcomeDesks(doc, {...options, level, onMount: () => todayReader.request()});

    function scheduleFrame() { if (frame === 0 && !stopped && awake()) frame = win.requestAnimationFrame(tick); }
    function requestSync() {
        if (stopped) return;
        if (record !== null && !record.host.isConnected) dropRecord();
        if (thinkingAnchor !== null && !thinkingAnchor.isConnected) {
            thinking?.remove(); thinking = null; thinkingAnchor = null;
        }
        if (edge !== null && !edge.isConnected) { edge.remove(); edge = null; }
        syncPending = true; scheduleFrame();
    }
    function targetLook(target, at = now()) {
        if (record === null || record.paused) return;
        record.from = mixLook(record.from, record.target, at - record.lookAt);
        record.fromCross = mixLook({x: record.fromCross, y: 0}, {x: record.targetCross, y: 0}, at - record.lookAt).x;
        record.targetCross = target.cross ?? 0;
        record.target = target; record.lookAt = at; scheduleFrame();
    }
    function followPointer(at) {
        if (record === null || pointer === null || typing) return;
        const matrix = record.lookSpace?.getScreenCTM?.();
        if (matrix !== null && matrix !== undefined) {
            const point = localPoint(matrix, pointer.x, pointer.y);
            if (point !== null) targetLook(pupilLook(record.kind, point.x, point.y, level), at);
            return;
        }
        const bounds = record.svg.getBoundingClientRect();
        if (bounds.width <= 0 || bounds.height <= 0) return;
        const width = record.kind === "book" ? 256 : 220, height = record.kind === "book" ? 256 : 96;
        targetLook(pupilLook(record.kind, (pointer.x - bounds.left) / bounds.width * width, (pointer.y - bounds.top) / bounds.height * height, level), at);
    }
    function tapped(frog) {
        if (!awake()) return;
        activity.reset(now());
        if (caps.melt) {
            const tap = frog.burst.tap(now());
            if (tap.phase !== "rest") {
                if (tap.triggered && !frog.paused) { melt(frog); showBubble(frog, frogWords("melt", {level, english: english()}), TIMING.melt); }
                return;
            }
        }
        if (caps.squish && !frog.paused) squish(frog);
        if (caps.bubbles) showBubble(frog, frogWords("click", {today, level, english: english()}), TIMING.bubble);
    }
    function dropRecord() {
        win.clearTimeout(deadline); deadline = 0;
        record?.dispose(); record = null; typing = false; nudged = false; chapter = null;
        idle.pause(now()); idle.reset(now()); todayReader.pause();
        if (awake() && welcome.hasVisible()) todayReader.request();
        activity.pause(now()); activity.reset(now());
    }
    function setPhase(phase) {
        if (record?.kind !== "peeker" || record.host.getAttribute("data-frog-phase") === phase) return;
        record.host.setAttribute("data-frog-phase", phase);
        record.headUntil = now() + (phase === "raised" ? TIMING.rise : TIMING.settle);
    }
    function updateIdle() {
        if (record?.kind !== "peeker" || !awake()) return;
        setPhase(idle.phase(now()));
        if (caps.bubbles && !nudged && idle.value(now()) >= TIMING.nudge) {
            nudged = true;
            showBubble(record, frogWords("idle", {today, level, english: english()}), TIMING.nudgeBubble);
        }
    }
    function armDeadline() {
        win.clearTimeout(deadline); deadline = 0;
        if (!awake() || record === null) return;
        const delays = [];
        const dream = idleDream();
        if (dream.next !== null) delays.push(dream.next);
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
        const anchor = busyTarget(structure);
        if (anchor === thinkingAnchor && thinking?.isConnected) return;
        thinking?.remove(); thinking = null; thinkingAnchor = anchor;
        if (anchor === null) return;
        thinking = doc.createElement("span");
        thinking.className = "milky-frog-thinking";
        thinking.setAttribute("data-milky-frog-thinking", "");
        thinking.append(svgNode(doc, THINKING_SVG));
        const text = doc.createElement("span"); text.textContent = english() ? "Frog is thinking…" : "奶蛙思考中…"; thinking.append(text);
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
        edge.title = english() ? "Expand Explorer" : "展开资源管理器"; edge.setAttribute("aria-label", edge.title);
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
        if (options.reducedMotion) return;
        const candidate = activeFrog(structure);
        if (candidate?.host !== record?.host || candidate?.kind !== record?.kind) {
            dropRecord();
            if (candidate !== null) {
                record = mountFrog(doc, candidate.host, candidate.kind, tapped, awake, armDeadline);
                if (record?.kind === "book") {
                    setDailyMood(record, today, new Date()); todayReader.request();
                } else if (record !== null) {
                    setPhase("rest"); todayReader.request();
                }
                if (record !== null) { idle.resume(now()); activity.resume(now()); }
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
    function idleDream() {
        if (record === null || typing || record.button.hasAttribute("data-frog-melted")) return {active: false, y: 0, next: null};
        return daydream(record.kind === "book" ? activity.value(now()) : idle.value(now()), record.kind, activity.value(now()));
    }
    function tick(at) {
        frame = 0;
        if (stopped || !awake()) return;
        if (syncPending) reconcile();
        if ((pointerDirty || record !== null && at < record.headUntil) && !typing) { pointerDirty = false; followPointer(at); }
        let continues = thinking !== null;
        if (record !== null && !record.paused) {
            const dream = idleDream();
            const next = dream.active ? {x: 0, y: dream.y} : mixLook(record.from, record.target, at - record.lookAt);
            if (next.x !== record.look.x || next.y !== record.look.y) {
                record.look = next;
                record.pupils.setAttribute("transform", `translate(${next.x.toFixed(3)} ${next.y.toFixed(3)})`);
            }
            const cross = dream.active ? 0 : mixLook({x: record.fromCross, y: 0}, {x: record.targetCross, y: 0}, at - record.lookAt).x;
            if (cross !== record.cross) {
                record.cross = cross;
                record.pupilLeft?.setAttribute("transform", `translate(${cross.toFixed(3)} 0)`);
                record.pupilRight?.setAttribute("transform", `translate(${(-cross).toFixed(3)} 0)`);
            }
            continues ||= dream.active || at < record.headUntil || at - record.lookAt < TIMING.look;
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
        activity.reset(now()); armDeadline();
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
        activity.reset(now()); targetLook({x: 0, y: 0}); armDeadline();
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
        record.typingTimer = win.setTimeout(() => { typing = false; pointerDirty = pointer !== null; scheduleFrame(); }, TIMING.typing);
    }
    function pause() {
        if (suspendedAt === null) suspendedAt = now();
        idle.pause(now()); activity.pause(now()); todayReader.pause();
        win.clearTimeout(deadline); deadline = 0;
        win.cancelAnimationFrame(frame); frame = 0;
        if (record !== null) {
            resetExtras(record);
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
                    record.headUntil += slept;
                    if (record.blinkAt !== null) record.blinkAt += slept;
                }
                thinkingSince += slept;
            }
            if (record !== null) { idle.resume(now()); activity.resume(now()); }
            if (record !== null || welcome.hasVisible()) todayReader.request();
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
    const observer = new win.MutationObserver(requestSync);
    const phaseObserver = new win.MutationObserver((records) => {
        if (records.some((mutation) => !mutation.target.closest("[data-milky-frog-thinking]"))) requestSync();
    });
    const statsObserver = new win.MutationObserver(() => {
        if ((record !== null || welcome.hasVisible()) && awake()) todayReader.request();
    });
    function observeHosts() {
        observer.disconnect(); phaseObserver.disconnect(); statsObserver.disconnect();
        for (const node of structure.nodes("[data-workbench-titlebar], [data-rail], [data-editor-group-head], .agent-conversation-view")) {
            observer.observe(node, {subtree: true, attributes: true,
                attributeFilter: ["aria-pressed", "aria-selected", "hidden", "data-status", "data-turn-status", "data-tone"]});
        }
        for (const node of structure.nodes("[data-editor-group], [data-editor-prose], .milky-frog-peeker-zone")) {
            observer.observe(node, {attributes: true, attributeFilter: ["aria-label", "hidden", "data-editor-group-active"]});
        }
        for (const node of structure.nodes("[data-status-phase]")) phaseObserver.observe(node, {childList: true, subtree: true});
        for (const node of structure.nodes('[data-shelf-stats], [data-workbench-item="nbook.stats.today"]')) statsObserver.observe(node, {childList: true, characterData: true, subtree: true});
    }
    const structure = watchStructure(doc, () => { observeHosts(); requestSync(); });
    observeHosts();
    root.setAttribute("data-milky-frog-level", level);
    if (!options.reducedMotion) {
        root.setAttribute("data-milky-frog-dynamic", "");
        doc.addEventListener("pointermove", onPointer, {passive: true});
        doc.addEventListener("keydown", onInput, {passive: true, capture: true});
        doc.addEventListener("input", onInput, {passive: true, capture: true});
        doc.addEventListener("scroll", requestSync, {passive: true, capture: true});
    }
    doc.addEventListener("visibilitychange", onVisibility);
    win.addEventListener("focus", onFocus); win.addEventListener("blur", onBlur);
    win.addEventListener("resize", requestSync, {passive: true});
    requestSync();
    return () => {
        if (stopped) return;
        stopped = true; cancelled.abort(); welcome.stop(); structure.stop(); observer.disconnect(); phaseObserver.disconnect(); statsObserver.disconnect(); pause(); dropRecord();
        thinking?.remove(); edge?.remove(); root.removeAttribute("data-milky-frog-dynamic"); root.removeAttribute("data-milky-frog-level");
        doc.removeEventListener("pointermove", onPointer);
        doc.removeEventListener("keydown", onInput, true); doc.removeEventListener("input", onInput, true);
        doc.removeEventListener("scroll", requestSync, true); doc.removeEventListener("visibilitychange", onVisibility);
        win.removeEventListener("focus", onFocus); win.removeEventListener("blur", onBlur); win.removeEventListener("resize", requestSync);
    };
}
