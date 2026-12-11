import {afterEach, describe, expect, test} from "bun:test";
import {Window} from "happy-dom";
import {SKIN} from "./host.js";
import {installInteractions} from "./interactions.js";
import {installPresentation} from "./presentation.js";

const cleanups = [];
afterEach(() => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); });
const book = '<article data-book-card="harbor"><div class="book-card__text"><h3 class="book-card__title">海港来信</h3><div class="book-card__foot"><span>2000 字</span><span class="book-card__running">今天 · 12:00 · 已打开</span></div></div><button class="book-card__more">更多</button></article>';
const recent = '<div data-shelf-recent><button><span class="shelf-desk__piece-excerpt">[港湾](project://book/港湾.md) 起雾了</span></button></div>';
const markdown = '<div data-editor-content><div data-editor-kind="nbook.markdown"><div class="markdown-control-root"><div class="markdown-control__scroller"><div data-editor-prose><p>章节正文</p></div></div></div></div></div>';
const agent = '<section class="agent-conversation-view"><div class="acv-stream__content"><article class="acv-turn"><div class="acv-message" data-role="assistant" data-status="done"><header class="acv-message__head"></header><div class="acv-blocks"><p>AI 正文</p></div></div></article></div><footer data-agent-composer></footer></section>';
const notice = (title, semantic = false) => `<div role="status" class="nb-notification"><span data-notification-icon></span><span><span class="block"${semantic ? " data-notification-title" : ""}>${title}</span><span class="block">通知正文</span><span data-notification-actions><button data-notification-action>打开设置</button></span></span><button data-close aria-label="关闭">关闭</button></div>`;

/** DOM 测试只提供布局读数和可控帧；节点更新、MutationObserver 和事件均用真实 DOM。 */
function scene(html, width = 1360, height = 850) {
    const win = new Window({width, height});
    const doc = win.document;
    doc.body.innerHTML = `<div id="app">${html}</div>`;
    doc.documentElement.setAttribute("data-nb-skin", SKIN);
    doc.hasFocus = () => true;
    const frames = new Map(), timers = new Map(), resizes = new Set();
    let id = 0, callbacks = 0;
    win.requestAnimationFrame = (callback) => { frames.set(++id, callback); return id; };
    win.cancelAnimationFrame = (key) => frames.delete(key);
    win.setTimeout = (callback) => { timers.set(++id, callback); return id; };
    win.clearTimeout = (key) => timers.delete(key);
    const NativeObserver = win.MutationObserver;
    win.MutationObserver = class extends NativeObserver {
        constructor(callback) { super((records, observer) => { callbacks++; callback(records, observer); }); }
    };
    win.ResizeObserver = class {
        nodes = new Set();
        constructor(callback) { this.callback = callback; resizes.add(this); }
        observe(node) { this.nodes.add(node); }
        unobserve(node) { this.nodes.delete(node); }
        disconnect() { this.nodes.clear(); }
    };
    function geometry(node, left, top, width, height, origin = {x: 0, y: 0}) {
        const natural = {left, top, width, height};
        node.getBoundingClientRect = () => {
            const positioned = node.hasAttribute("data-milky-frog-toast-safe");
            const value = (name, fallback) => parseFloat(node.style.getPropertyValue(name)) || fallback;
            const x = positioned ? value("--milky-frog-toast-x", 16) + origin.x : natural.left;
            const y = positioned ? value("--milky-frog-toast-y", 16) + origin.y : natural.top;
            const w = positioned ? value("--milky-frog-toast-width", natural.width) : natural.width;
            const h = positioned ? Math.min(value("--milky-frog-toast-height", height), natural.height) : natural.height;
            return new win.DOMRect(x, y, w, h);
        };
        Object.defineProperty(node, "scrollHeight", {configurable: true, get: () => natural.height});
        return natural;
    }
    async function mutations() { await Promise.resolve(); await Promise.resolve(); }
    async function flush(limit = 12) {
        for (let turn = 0; turn < limit; turn++) {
            await mutations();
            if (frames.size === 0) break;
            const pending = [...frames.values()]; frames.clear();
            for (const callback of pending) callback((turn + 1) * 20);
        }
        await mutations();
    }
    function start() { const stop = installPresentation(doc); cleanups.push(stop); return stop; }
    cleanups.push(() => win.close());
    return {doc, win, frames, timers, geometry, mutations, flush, start, callbacks: () => callbacks,
        measured: () => [...resizes].flatMap((observer) => [...observer.nodes])};
}

describe("显示层的挂载、更新与撤回", () => {
    test("在原书卡与摘录交互内显示副本，停止后原 DOM 完整恢复", async () => {
        const s = scene(`<div data-shelf-cards>${book}</div>${recent}${markdown}`);
        const before = s.doc.body.innerHTML;
        const original = s.doc.querySelector(".book-card__running");
        const excerpt = s.doc.querySelector(".shelf-desk__piece-excerpt");
        const stop = s.start(); await s.flush();
        expect(s.doc.querySelector(".milky-frog-open-badge")?.textContent).toBe("已打开");
        expect(s.doc.querySelector(".milky-frog-book-time")?.textContent).toBe("今天 · 12:00");
        expect(s.doc.querySelector('[data-milky-frog-view="excerpt"]')?.textContent).toBe("港湾 起雾了");
        expect(s.doc.querySelector(".milky-frog-excerpt-link")?.closest("button")).toBe(excerpt.closest("button"));
        expect(s.doc.querySelectorAll(".milky-frog-peeker-zone")).toHaveLength(1);
        expect(original.textContent).toBe("今天 · 12:00 · 已打开");
        stop(); await s.flush();
        expect(s.doc.body.innerHTML).toBe(before);
        expect(s.measured()).toHaveLength(0);
        expect(s.frames.size).toBe(0);
    });

    test("合并局部文字更新，打开状态消失与普通摘录恢复时撤掉副本", async () => {
        const s = scene(`<div data-shelf-cards>${book}</div>${recent}`);
        s.start(); await s.flush();
        const source = s.doc.querySelector(".book-card__running");
        const excerpt = s.doc.querySelector('[data-milky-frog-source="excerpt"]');
        source.firstChild.data = "13:00 · Open";
        source.firstChild.data = "14:00 · Open";
        excerpt.firstChild.data = '[<img src=x onerror=alert(1)>](a.md)';
        await s.flush();
        expect(s.doc.querySelectorAll(".milky-frog-open-badge")).toHaveLength(1);
        expect(s.doc.querySelector(".milky-frog-book-time").textContent).toBe("14:00");
        expect(s.doc.querySelector(".milky-frog-open-badge").textContent).toBe("Open");
        expect(s.doc.querySelector('[data-milky-frog-view="excerpt"]').textContent).toBe("<img src=x onerror=alert(1)>");
        expect(s.doc.querySelector("img")).toBeNull();
        source.className = "";
        excerpt.textContent = "普通摘录";
        await s.flush();
        expect(s.doc.querySelector("[data-milky-frog-source]")).toBeNull();
        expect(s.doc.querySelector("[data-milky-frog-view]")).toBeNull();
    });

    test("旧版 scene/style 与显式 skin ID 均可反复激活，其他 ID 优先关闭", async () => {
        const s = scene(book);
        const root = s.doc.documentElement;
        root.setAttribute("data-nb-skin", "nbook");
        s.start(); await s.flush();
        expect(s.doc.querySelector("[data-milky-frog-view]")).toBeNull();
        root.removeAttribute("data-nb-skin");
        root.setAttribute("data-nb-skin-scene", "");
        root.style.setProperty("--nb-scene", 'url("/plugins/danieldexter.milky-frog/files/assets/desk.png")');
        await s.flush();
        expect(s.doc.querySelector(".milky-frog-open-badge")).not.toBeNull();
        root.setAttribute("data-nb-skin", "another.skin"); await s.flush();
        expect(s.doc.querySelector("[data-milky-frog-view]")).toBeNull();
        root.setAttribute("data-nb-skin", SKIN); root.removeAttribute("style"); await s.flush();
        expect(s.doc.querySelectorAll(".milky-frog-open-badge")).toHaveLength(1);
    });

    test("发现延迟挂载、空书架新增卡片，移除时释放 detached 节点，重挂后再次显示", async () => {
        const s = scene("");
        s.start(); await s.flush();
        s.doc.querySelector("#app").innerHTML = `<div class="bookshelf-page"><div data-shelf-cards></div></div>${markdown}`;
        await s.flush();
        s.doc.querySelector("[data-shelf-cards]").innerHTML = book; await s.flush();
        const card = s.doc.querySelector("[data-book-card]");
        const source = card.querySelector(".book-card__running");
        card.remove(); await s.flush();
        expect(source.hasAttribute("data-milky-frog-source")).toBe(false);
        expect(card.querySelector("[data-milky-frog-view]")).toBeNull();
        s.doc.querySelector("[data-shelf-cards]").append(card); await s.flush();
        expect(card.querySelectorAll(".milky-frog-open-badge")).toHaveLength(1);
        const editor = s.doc.querySelector("[data-editor-content]");
        editor.remove(); await s.flush();
        expect(editor.querySelector(".milky-frog-peeker-zone")).toBeNull();
        expect(s.measured().every((node) => node.isConnected)).toBe(true);
    });

    test("停止撤销待执行帧，已经取走的滞后回调也不能重新挂载；可重新安装", async () => {
        const s = scene(book + markdown);
        const stop = s.start();
        const late = [...s.frames.values()];
        stop();
        for (const callback of late) callback(100);
        await s.flush();
        expect(s.doc.querySelector("[data-milky-frog-view]")).toBeNull();
        expect(s.frames.size).toBe(0);
        s.start(); await s.flush();
        expect(s.doc.querySelectorAll(".milky-frog-open-badge")).toHaveLength(1);
    });

    test("真实冷启动的非空书架骨架和工作台持久挂载槽分阶段填入后都能发现", async () => {
        const s = scene('<div class="nb-workbench-page"><main class="bookshelf-page"><div class="bookshelf-page__column"><header>书架</header><div data-shelf-loading><span>加载中</span></div></div></main></div>');
        s.start(); await s.flush();
        const page = s.doc.querySelector(".nb-workbench-page");
        s.doc.querySelector("[data-shelf-loading]").outerHTML = `<section data-shelf-desk>${recent}<div data-shelf-mascot></div></section><div data-shelf-cards>${book}</div>`;
        await s.flush();
        expect(s.doc.querySelectorAll(".milky-frog-open-badge")).toHaveLength(1);
        expect(s.doc.querySelector('[data-milky-frog-view="excerpt"]')).not.toBeNull();
        page.innerHTML = '<div class="workbench-shell-host"><span>加载工作台</span></div>';
        await s.flush();
        page.querySelector(".workbench-shell-host").innerHTML = '<div class="workbench-shell"><div data-shell-titlebar></div><div data-workbench-surface><div class="workbench-surface__content-clip" data-test-editor></div><div class="workbench-surface__content-clip" data-test-agent></div></div></div>';
        await s.flush();
        page.querySelector("[data-test-editor]").innerHTML = '<section data-editor-group="main"><div data-editor-content><div data-editor-kind="nbook.markdown"><span>加载编辑器</span></div></div></section>';
        page.querySelector("[data-test-agent]").innerHTML = '<div class="workbench-view-frame"><div><div class="h-full w-full"><div class="acv-messages"><div class="acv-messages__chat"><div><div data-test-chat-mount></div></div></div></div></div></div></div>';
        await s.flush();
        page.querySelector("[data-editor-kind]").innerHTML = '<div><div class="markdown-control-root"><div data-editor-prose><p>章节正文</p></div></div></div>';
        page.querySelector("[data-test-chat-mount]").innerHTML = agent;
        await s.flush();
        expect(s.doc.querySelectorAll(".milky-frog-peeker-zone")).toHaveLength(1);
        const composer = s.doc.querySelector("[data-agent-composer]");
        composer.innerHTML = '<div class="acv-notice-card"></div>';
        s.geometry(composer, 910, 600, 400, 220);
        s.geometry(composer.firstElementChild, 920, 610, 380, 130);
        const stack = s.doc.createElement("div"); stack.setAttribute("data-notification-stack", "");
        stack.innerHTML = notice("下次启动起将发送基础统计");
        s.geometry(stack.firstElementChild, 920, 650, 416, 160);
        page.append(stack); await s.flush();
        expect(stack.firstElementChild.hasAttribute("data-milky-frog-toast-safe")).toBe(true);
    });

    test("编辑正文与 AI 流的字符和块更新不唤醒插件观察器或调度帧", async () => {
        const s = scene(`<div class="workbench-surface__content-clip">${markdown}</div><div class="workbench-surface__content-clip">${agent}</div>`);
        s.start();
        cleanups.push(installInteractions(s.doc, {use: () => ({shelf: async () => ({ok: true, value: []})})}));
        await s.flush();
        const count = s.callbacks();
        s.doc.querySelector("[data-editor-prose] p").firstChild.data = "章节继续";
        s.doc.querySelector("[data-editor-prose]").append(s.doc.createElement("p"));
        s.doc.querySelector(".acv-blocks p").firstChild.data = "AI 继续";
        s.doc.querySelector(".acv-blocks").append(s.doc.createElement("p"));
        await s.mutations();
        expect(s.callbacks()).toBe(count);
        expect(s.frames.size).toBe(0);
    });
});

describe("统计通知的独立避让", () => {
    function narrow() {
        const s = scene(`<div data-workbench-titlebar></div><div data-header-title>新对话</div><div data-rail="sidebar"></div><div data-rail="auxiliarybar"></div>${agent}<div data-notification-stack role="region" tabindex="-1" style="transform: translateX(-50%)">${notice("下次启动起将发送基础统计")}${notice("What is sent has changed", true)}${notice("普通通知")}</div>`, 390, 820);
        const composer = s.doc.querySelector("[data-agent-composer]");
        composer.innerHTML = '<div class="acv-notice-card"><button>设置模型</button></div><textarea></textarea>';
        s.geometry(s.doc.querySelector("[data-workbench-titlebar]"), 0, 0, 390, 44);
        s.geometry(s.doc.querySelector("[data-header-title]"), 48, 48, 294, 36);
        s.geometry(s.doc.querySelector('[data-rail="sidebar"]'), 0, 44, 48, 776);
        s.geometry(s.doc.querySelector('[data-rail="auxiliarybar"]'), 342, 44, 48, 776);
        s.geometry(composer, 48, 566, 294, 238);
        s.geometry(s.doc.querySelector(".acv-notice-card"), 60, 570, 270, 120);
        const stack = s.doc.querySelector("[data-notification-stack]");
        const cards = [...stack.querySelectorAll(".nb-notification")];
        s.geometry(stack, -20, 600, 390, 204);
        s.geometry(cards[0], 40, 590, 310, 140, {x: -20, y: 600});
        s.geometry(cards[1], 40, 450, 310, 140, {x: -20, y: 600});
        s.geometry(cards[2], 40, 710, 310, 94);
        return {s, stack, cards, composer};
    }

    test("无模型卡时保留宿主原队列；纯正文同文、其他通知都不冒充标题", async () => {
        const s = scene(`<div data-notification-stack>${notice("下次启动起将发送基础统计")}</div>`);
        s.start(); await s.flush();
        expect(s.doc.querySelector("[data-milky-frog-toast-safe]")).toBeNull();
        const {s: n, cards} = narrow();
        cards[0].innerHTML = '<span><span class="block">下次启动起将发送基础统计</span></span>';
        cards[1].querySelector("[data-notification-title]").textContent = "普通语义标题";
        cards[1].setAttribute("aria-label", "What is sent has changed");
        n.start(); await n.flush();
        expect(n.doc.querySelector("[data-milky-frog-toast-safe]")).toBeNull();
    });

    test("390px 双轨中使用实际 270px 安全带，多条不重叠，普通通知和原交互保留", async () => {
        const {s, stack, cards, composer} = narrow();
        const stackStyle = stack.getAttribute("style"), ordinary = cards[2].outerHTML;
        const parent = cards[0].parentNode;
        const action = cards[0].querySelector("[data-notification-action]");
        let clicked = 0;
        action.addEventListener("click", () => clicked++);
        s.start(); await s.flush();
        const a = cards[0].getBoundingClientRect(), b = cards[1].getBoundingClientRect();
        for (const bounds of [a, b]) {
            expect(bounds.left).toBeGreaterThanOrEqual(60);
            expect(bounds.right).toBeLessThanOrEqual(330);
            expect(bounds.top).toBeGreaterThanOrEqual(96);
            expect(bounds.bottom).toBeLessThanOrEqual(composer.getBoundingClientRect().top - 12);
        }
        expect(a.bottom <= b.top || b.bottom <= a.top).toBe(true);
        expect(cards[0].parentNode).toBe(parent);
        expect(stack.getAttribute("style")).toBe(stackStyle);
        expect(cards[2].outerHTML).toBe(ordinary);
        expect(cards[0].getAttribute("role")).toBe("status");
        action.focus(); action.click();
        expect(s.doc.activeElement).toBe(action);
        expect(clicked).toBe(1);
        stack.setAttribute("inert", ""); await s.flush();
        expect(stack.contains(action)).toBe(true);
        expect(stack.hasAttribute("inert")).toBe(true);
    });

    test("模型卡移除时原通知回到队列，更新为其他消息和停止均移除几何属性", async () => {
        const {s, cards} = narrow();
        cards[0].style.color = "red";
        const stop = s.start(); await s.flush();
        s.doc.querySelector(".acv-notice-card").remove(); await s.flush();
        expect(cards[0].hasAttribute("data-milky-frog-toast-safe")).toBe(false);
        expect(cards[0].style.cssText).toBe("color: red;");
        expect(cards[1].hasAttribute("style")).toBe(false);
        const card = s.doc.createElement("div"); card.className = "acv-notice-card";
        s.geometry(card, 60, 570, 270, 120);
        s.doc.querySelector("[data-agent-composer]").prepend(card); await s.flush();
        expect(cards[0].hasAttribute("data-milky-frog-toast-safe")).toBe(true);
        cards[1].querySelector("[data-notification-title]").textContent = "已保存"; await s.flush();
        expect(cards[1].hasAttribute("data-milky-frog-toast-safe")).toBe(false);
        stop();
        expect(cards[0].style.cssText).toBe("color: red;");
        expect(s.doc.querySelector("[data-milky-frog-toast-safe]")).toBeNull();
    });

    test("宽屏优先右栏外的编辑区底部，并避开底部工具条", async () => {
        const s = scene(`<div data-workbench-titlebar></div>${markdown}${agent}<div class="markdown-toolbar"></div><div data-notification-stack>${notice("Usage statistics are turned off for now")}</div>`);
        s.doc.querySelector("[data-agent-composer]").innerHTML = '<div class="acv-notice-card"></div>';
        s.geometry(s.doc.querySelector("[data-workbench-titlebar]"), 0, 0, 1360, 44);
        s.geometry(s.doc.querySelector("[data-editor-content]"), 395, 80, 511, 730);
        s.geometry(s.doc.querySelector(".markdown-toolbar"), 395, 752, 511, 48);
        s.geometry(s.doc.querySelector("[data-agent-composer]"), 913, 600, 399, 210);
        s.geometry(s.doc.querySelector(".acv-notice-card"), 925, 610, 375, 120);
        const toast = s.doc.querySelector(".nb-notification");
        s.geometry(toast, 928, 650, 416, 160);
        s.start(); await s.flush();
        const bounds = toast.getBoundingClientRect();
        expect(bounds.left).toBeGreaterThanOrEqual(395);
        expect(bounds.right).toBeLessThanOrEqual(906);
        expect(bounds.bottom).toBeLessThanOrEqual(740);
        expect(bounds.top).toBeGreaterThanOrEqual(80);
    });
});

test("局部运行属性更新仍显示原 AI 状态旁的思考图，结束与停止可撤回", async () => {
    const s = scene(agent);
    const view = s.doc.querySelector(".agent-conversation-view");
    s.geometry(view, 900, 50, 400, 750);
    const stop = installInteractions(s.doc, {use: () => ({shelf: async () => ({ok: true, value: []})})});
    cleanups.push(stop); await s.flush();
    const message = s.doc.querySelector(".acv-message");
    message.setAttribute("data-status", "running");
    message.querySelector("header").innerHTML = '<span role="status"><span class="animate-spin"></span></span>';
    await s.flush(2);
    expect(s.doc.querySelectorAll("[data-milky-frog-thinking]")).toHaveLength(1);
    expect(message.querySelector('[role="status"]')).not.toBeNull();
    message.setAttribute("data-status", "done"); await s.flush(2);
    expect(s.doc.querySelector("[data-milky-frog-thinking]")).toBeNull();
    stop();
    expect(s.doc.documentElement.hasAttribute("data-milky-frog-dynamic")).toBe(false);
    expect(s.frames.size).toBe(0);
    expect(s.timers.size).toBe(0);
});

test("书房统计的局部更新仍读取真实今日字数，后台移除角色也立即清理计时", async () => {
    const s = scene(`<div data-shelf-desk><div data-shelf-stats><span>今天 0 字</span></div><div data-shelf-mascot><neurobook-mood state="idle"></neurobook-mood></div></div>`);
    const host = s.doc.querySelector("[data-shelf-mascot]");
    const official = host.firstElementChild;
    s.geometry(host, 900, 80, 168, 168);
    let today = 0, calls = 0;
    const stop = installInteractions(s.doc, {use: () => ({shelf: async () => { calls++; return {ok: true, value: [{stats: {today}}]}; }})});
    cleanups.push(stop); await s.flush();
    expect(host.querySelector("[data-today-words]")?.getAttribute("data-today-words")).toBe("0");
    const before = calls;
    today = 2000;
    s.doc.querySelector("[data-shelf-stats] span").firstChild.data = "今天 2000 字";
    await s.flush();
    expect(calls).toBe(before + 1);
    expect(host.querySelector("[data-today-words]")?.getAttribute("data-today-words")).toBe("2000");
    s.win.dispatchEvent(new s.win.Event("blur"));
    host.remove(); await s.mutations();
    expect(host.hasAttribute("data-milky-frog-live")).toBe(false);
    expect(host.querySelector("[data-milky-frog-figure]")).toBeNull();
    expect(host.firstElementChild).toBe(official);
    expect(s.timers.size).toBe(0);
    expect(s.frames.size).toBe(0);
});
