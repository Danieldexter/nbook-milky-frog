import {afterEach, describe, expect, mock, test} from "bun:test";
import {Window} from "happy-dom";
import {inlineLinkParts, inlineLinksToText} from "./inline-links.js";
import {SKIN} from "./host.js";

const settingsKey = Symbol("settings");
const commandServiceKey = Symbol("commands");
mock.module("@notnotype/nb-plugin-sdk/settings", () => ({settingsKey}));
mock.module("@notnotype/nb-plugin-sdk/commands", () => ({commandServiceKey}));
const {activate} = await import("./browser.js");
const cleanup = [];
afterEach(() => { for (const stop of cleanup.splice(0).reverse()) stop(); });

/** 可推进到具体节拍；观察器与事件用真实DOM，布局和本地图片解码是显式输入。 */
function browserScene({level = "playful", reduced = false, decode = true, welcome = true, shelf = false, bots, execute} = {}) {
    const win = new Window({width: 1360, height: 850});
    const doc = win.document;
    const oldDocument = globalThis.document;
    globalThis.document = doc;
    doc.documentElement.setAttribute("data-nb-skin", SKIN);
    doc.documentElement.lang = "zh-CN";
    doc.body.innerHTML = `<div id="app"><div class="nb-workbench-page"><div ${shelf ? '' : 'data-workbench-surface'}>
        <div data-editor-content><div data-editor-page="nbook.welcome">${welcome ? '<div data-welcome-page><button data-welcome-new-chapter>新建章节</button><a href="#chapter">章节</a></div>' : '<span data-editor-page-pending>正在加载</span>'}</div></div>
        ${shelf ? '<div data-shelf-mascot><neurobook-mood state="idle"></neurobook-mood></div>' : ''}
        <footer data-workbench-status-bar><span data-workbench-item="nbook.stats.today">今日0字</span></footer>
    </div></div></div>`;
    let time = 0, id = 0, focused = true, ready = decode, today = 0, reads = 0;
    const frames = new Map(), timers = new Map(), media = new Map(), decoders = [];
    doc.hasFocus = () => focused;
    win.performance.now = () => time;
    win.requestAnimationFrame = (callback) => { frames.set(++id, callback); return id; };
    win.cancelAnimationFrame = (key) => frames.delete(key);
    win.setTimeout = (callback, delay = 0) => { timers.set(++id, {at: time + Math.max(1, delay), callback}); return id; };
    win.clearTimeout = (key) => timers.delete(key);
    win.matchMedia = (query) => {
        if (!media.has(query)) media.set(query, {matches: query.includes("reduced-motion") && reduced, listeners: new Set(),
            addEventListener(_, fn) { this.listeners.add(fn); }, removeEventListener(_, fn) { this.listeners.delete(fn); }});
        return media.get(query);
    };
    win.ResizeObserver = class {
        nodes = new Set();
        constructor(callback) { this.callback = callback; }
        observe(node) {
            if (this.nodes.has(node)) return;
            this.nodes.add(node); win.queueMicrotask(() => { if (this.nodes.has(node)) this.callback([{target: node}]); });
        }
        unobserve(node) { this.nodes.delete(node); }
        disconnect() { this.nodes.clear(); }
    };
    win.HTMLImageElement.prototype.decode = () => ready ? Promise.resolve() : new Promise((resolve) => decoders.push(resolve));
    win.HTMLElement.prototype.getBoundingClientRect = function () {
        if (!this.isConnected) return new win.DOMRect();
        if (this.matches("[data-welcome-page]")) return new win.DOMRect(100, 50, 600, 750);
        if (this.matches("[data-milky-frog-desk-stage]")) return new win.DOMRect(100, 400, 372.5, 260.5);
        if (this.matches("[data-shelf-mascot]")) return new win.DOMRect(900, 80, 168, 168);
        if (this.matches(".markdown-control-root")) return new win.DOMRect(100, 50, 600, 750);
        if (this.matches("[data-editor-prose]")) return new win.DOMRect(148, 100, 504, 640);
        if (this.matches(".milky-frog-peeker-zone")) return new win.DOMRect(100, 764, 600, 36);
        if (this.matches("[data-workbench-surface], .milky-frog-pet-lane")) return new win.DOMRect(0, 36, 1360, 792);
        return new win.DOMRect();
    };
    Object.defineProperty(win.HTMLElement.prototype, "clientWidth", {configurable: true, get() { return this.getBoundingClientRect().width; }});
    Object.defineProperty(win.HTMLElement.prototype, "clientHeight", {configurable: true, get() { return this.getBoundingClientRect().height; }});
    let settingListener = null;
    const values = new Map([["danieldexter.milky-frog/dynamicInteractions", true], ["danieldexter.milky-frog/interactionLevel", level], ["danieldexter.milky-frog/deskPet", "theme"]]);
    const stops = [], writes = [];
    const settings = {
        get: (setting) => values.get(setting.key) ?? setting.declaration.default,
        onDidChange(fn) { settingListener = fn; return () => { settingListener = null; }; },
        async update({key}, value, {layer}) {
            writes.push({key, value, layer});
            await Promise.resolve();
            values.set(key, value); settingListener?.(new Set([key]));
            return {ok: true};
        },
    };
    activate({
        services: {
            require: () => settings,
            resolve: async key => key === commandServiceKey && execute ? {status: "resolved", instance: {execute}} : {status: "missing"},
        },
        remote: {
            lookup: async contract => ({ok: true, value: bots && contract.version === 6 ? {status: "provided", state: "available"} : {status: "version-changed", version: 5}}),
            use: contract => contract.id === "nbook.bots/bots" ? bots : {shelf: async () => { reads++; return {ok: true, value: [{stats: {today}}]}; }},
        },
        onStop: (stop) => stops.push(stop),
    }, "http://localhost/plugins/milky-frog/assets/");
    const stop = () => { for (const dispose of stops.splice(0)) dispose(); };
    cleanup.push(() => { stop(); win.close(); globalThis.document = oldDocument; });
    async function mutations() { for (let turn = 0; turn < 10; turn++) await Promise.resolve(); }
    async function flush() {
        for (let turn = 0; turn < 24; turn++) {
            await mutations(); if (frames.size === 0) break;
            const pending = [...frames.values()]; frames.clear(); for (const callback of pending) callback(time);
        }
        await mutations();
    }
    async function advance(ms) {
        const end = time + ms;
        for (let count = 0; count < 1000; count++) {
            const due = [...timers].filter(([, item]) => item.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (due === undefined) break;
            time = due[1].at; timers.delete(due[0]); due[1].callback(); await flush();
        }
        time = end; await flush();
    }
    function event(type, target, x, y, pointerType = "mouse") {
        const e = new win.MouseEvent(type, {bubbles: true, clientX: 100 + x / 2, clientY: 400 + y / 2});
        Object.defineProperty(e, "pointerType", {value: pointerType}); target.dispatchEvent(e); return e;
    }
    return {win, doc, frames, timers, stop, flush, advance, event, writes, reads: () => reads,
        host: () => doc.querySelector("[data-welcome-page]"), stage: () => doc.querySelector("[data-milky-frog-desk-stage]"),
        async decode() { ready = true; for (const resolve of decoders.splice(0)) resolve(); await flush(); },
        async level(value) { values.set("danieldexter.milky-frog/interactionLevel", value); settingListener(new Set(["danieldexter.milky-frog/interactionLevel"])); await flush(); },
        async enabled(value) { values.set("danieldexter.milky-frog/dynamicInteractions", value); settingListener(new Set(["danieldexter.milky-frog/dynamicInteractions"])); await flush(); },
        async petMode(value) { values.set("danieldexter.milky-frog/deskPet", value); settingListener(new Set(["danieldexter.milky-frog/deskPet"])); await flush(); },
        async petSize(value) { values.set("danieldexter.milky-frog/deskPetSize", value); settingListener(new Set(["danieldexter.milky-frog/deskPetSize"])); await flush(); },
        async preference(query, value) { const item = win.matchMedia(query); item.matches = value; for (const listener of item.listeners) listener(item); await flush(); },
        async today(value) { today = value; doc.querySelector('[data-workbench-item="nbook.stats.today"]').textContent = `今日${value}字`; await flush(); },
        blur() { focused = false; win.dispatchEvent(new win.Event("blur")); },
    };
}

async function chapterScene(options) {
    const scene = browserScene({welcome: false, ...options});
    const {doc} = scene;
    doc.querySelector("[data-editor-content]").innerHTML = '<div data-editor-kind="nbook.markdown"><div class="markdown-control-root"><div data-editor-prose contenteditable="true"></div></div></div>';
    await scene.flush();
    const pet = () => doc.querySelector(".milky-frog-pet");
    const position = () => new scene.win.DOMMatrix(pet().parentElement.style.transform);
    function dragTo(x, y) {
        const frog = pet(), bounds = frog.closest(".desk-pet-track").getBoundingClientRect();
        const start = position();
        function pointer(type, clientX, clientY) {
            frog.dispatchEvent(new scene.win.PointerEvent(type, {pointerId: 1, isPrimary: true, button: 0, clientX, clientY}));
        }
        pointer("pointerdown", bounds.left + start.m41 + 28, bounds.bottom + start.m42 - 28);
        pointer("pointermove", x, y);
        pointer("pointerup", x, y);
    }
    return {...scene, pet, position, dragTo};
}

describe("奶蛙桌宠", () => {
    test("领养一次，改名后仍从桌宠进入同一条主对话，同名的其他岗位不被绑定", async () => {
        const items = [{id: "lyra", name: "奶蛙", profile: "nbook.bots.companion"}];
        const opened = [];
        let changed;
        const bots = {
            events: {botsChanged: {async subscribe(_, listener) {
                changed = listener;
                return {ok: true, value: {release() { changed = null; }}};
            }}},
            list: async () => ({ok: true, value: items}),
            async create({preset, name}) {
                if (preset !== "danieldexter.milky-frog.milky-frog") return {ok: false, code: "unknown-preset"};
                const id = `milky-frog-${items.length + 1}`;
                items.push({id, name, profile: "danieldexter.milky-frog.assistant"});
                changed(items);
                return {ok: true, value: {botId: id}};
            },
            ensureMain: async ({botId}) => ({ok: true, value: {sessionId: `bot-${botId}`}}),
        };
        const s = await chapterScene({bots, execute: async (id, args) => { opened.push([id, args]); return {ok: true}; }});
        const control = () => s.doc.querySelector("[data-milky-frog-adopt]");
        expect(items).toHaveLength(1);
        expect(control().textContent).toBe("领养奶蛙");
        control().click(); control().click(); await s.flush();
        expect(items).toHaveLength(2);
        expect(items[0]).toEqual({id: "lyra", name: "奶蛙", profile: "nbook.bots.companion"});
        expect(items[1].name).toBe("奶蛙");
        expect(opened).toHaveLength(0);
        items[1].name = "小黄"; changed(items);
        expect(control().title).toContain("小黄");
        control().click(); await s.flush();
        expect(opened).toEqual([["nbook.agent.focus-session", {sessionId: "bot-milky-frog-2"}]]);
        items.pop(); changed(items);
        expect(control().textContent).toBe("领养奶蛙");
        s.stop(); expect(changed).toBeNull(); expect(control()).toBeNull();
    });

    test("旧版只给升级指引，关闭动画不移除欢迎页入口，切走主题收回入口", async () => {
        const s = browserScene(); await s.flush(); await s.enabled(false);
        s.host().querySelector("[data-milky-frog-adopt]").click(); await s.flush();
        expect(s.host().querySelector('[role="status"]').textContent).toContain("奶蛙助手（书房）");
        s.doc.documentElement.setAttribute("data-nb-skin", "nbook"); await s.flush();
        expect(s.doc.querySelector("[data-milky-frog-adopt]")).toBeNull();
    });

    test("只接管蛙身上的组合滚轮，按比例连续缩放，不改正文或重置动作", async () => {
        const s = await chapterScene();
        const frog = s.pet(), prose = s.doc.querySelector("[data-editor-prose]");
        const key = "danieldexter.milky-frog/deskPetSize";
        let editorZooms = 0;
        s.doc.querySelector("[data-editor-content]").addEventListener("wheel", event => { if (event.ctrlKey) editorZooms++; }, true);
        function scroll(target, deltaY, modifiers) {
            const event = new s.win.WheelEvent("wheel", {bubbles: true, cancelable: true, deltaY});
            // Happy DOM 的 WheelEvent 只读取位移，修饰键需要另外提供。
            Object.assign(event, modifiers);
            target.dispatchEvent(event);
            return event.defaultPrevented;
        }
        expect(scroll(frog, -100, {})).toBe(false);
        expect(scroll(prose, -100, {ctrlKey: true})).toBe(false);
        expect(s.writes).toHaveLength(0);
        frog.click(); frog.click();
        expect(scroll(frog, -100, {ctrlKey: true})).toBe(true);
        expect(scroll(frog, -100, {metaKey: true})).toBe(true);
        expect(frog.closest(".desk-pet-track").style.getPropertyValue("--desk-pet-size")).toBe("88px");
        await s.advance(150);
        expect(s.writes).toEqual([{key, value: 88, layer: "user"}]);
        expect(s.pet().dataset.action).toBe("laugh");
        scroll(frog, -25, {metaKey: true});
        await s.advance(150);
        expect(s.writes.at(-1)).toEqual({key, value: 93, layer: "user"});
        await s.petSize(42);
        scroll(frog, 2000, {ctrlKey: true});
        scroll(frog, 100, {ctrlKey: true});
        await s.advance(150);
        expect(s.writes.at(-1)).toEqual({key, value: 24, layer: "user"});
        expect(s.writes).toHaveLength(3);
        expect(editorZooms).toBe(1);
    });

    test("巨型奶蛙最多占短边九成，适配窗口不覆盖偏好，缩小从可见尺寸起步", async () => {
        const s = await chapterScene();
        const frog = s.pet(), lane = frog.closest(".desk-pet-track");
        const size = () => lane.style.getPropertyValue("--desk-pet-size");
        await s.petSize(900);
        expect(size()).toBe("712px");
        expect(s.writes).toHaveLength(0);
        const wheel = deltaY => frog.dispatchEvent(Object.assign(new s.win.WheelEvent("wheel", {bubbles: true, deltaY}), {ctrlKey: true}));
        wheel(-100); await s.advance(150);
        expect(s.writes).toHaveLength(0);
        wheel(100); await s.advance(150);
        expect(size()).toBe("570px");
        expect(s.writes.at(-1).value).toBe(570);
        wheel(-2000); await s.advance(150);
        expect(size()).toBe("712px");
        expect(s.writes.at(-1).value).toBe(712);
    });

    test("跨分栏拖动后留在松手处，切到欢迎页不重建，放大时仍在工作台内", async () => {
        const s = await chapterScene();
        const frog = s.pet(), content = s.doc.querySelector("[data-editor-content]");
        expect(content.contains(frog)).toBe(false);
        s.dragTo(1200, 200);
        expect(s.position().m41).toBeCloseTo(1172);
        expect(s.position().m42).toBeCloseTo(-600);
        content.innerHTML = '<div data-editor-page><div data-welcome-page></div></div>';
        await s.flush();
        expect(s.doc.querySelectorAll(".milky-frog-pet")).toHaveLength(1);
        expect(s.pet() === frog).toBe(true);
        s.dragTo(1360, 0);
        await s.petSize(84);
        expect(s.position().m41).toBe(1360 - 84);
        expect(s.position().m42).toBe(84 - 792);
    });

    test("在工作台内横向和纵向漫步、输入时停步看书、连点大笑、久置睡觉，失焦停止调度", async () => {
        const s = await chapterScene();
        const frog = s.pet();
        expect(frog.dataset.action).toBe("walk");
        const moving = frog.parentElement;
        const start = s.position();
        await s.advance(60);
        const next = s.position();
        expect(next.m41).not.toBe(start.m41);
        expect(next.m42).not.toBe(start.m42);
        s.doc.querySelector("[data-editor-prose]").dispatchEvent(new s.win.InputEvent("input", {bubbles: true}));
        expect(frog.dataset.action).toBe("read");
        const resting = moving.style.transform;
        await s.advance(3000);
        expect(moving.style.transform).toBe(resting);
        frog.click(); await s.advance(200); frog.click();
        expect(frog.dataset.action).toBe("laugh");
        await s.advance(2000);
        expect(frog.dataset.action).toBe("walk");
        await s.advance(46000);
        expect(frog.dataset.action).toBe("sleep");
        frog.click(); expect(frog.dataset.action).toBe("pat");
        s.blur(); await s.flush();
        expect(s.frames.size + s.timers.size).toBe(0);
    });

    test("经过正文时，开始输入和长时间打盹都会让出阅读位置", async () => {
        const s = await chapterScene();
        const frog = s.pet(), prose = s.doc.querySelector("[data-editor-prose]");
        s.dragTo(300, 360);
        prose.dispatchEvent(new s.win.InputEvent("input", {bubbles: true}));
        expect(s.position().m41 + 56).toBeLessThanOrEqual(prose.getBoundingClientRect().left);
        s.dragTo(300, 360);
        expect(s.position().m41).toBeCloseTo(272);
        await s.advance(46000);
        expect(frog.dataset.action).toBe("sleep");
        expect(s.position().m41 + 56).toBeLessThanOrEqual(prose.getBoundingClientRect().left);
    });
    test("单独关闭不重置探头，跨主题只按需启用，静音、减弱动效和卸载都撤回", async () => {
        const s = await chapterScene();
        const peeker = s.doc.querySelector('[data-milky-frog-figure="peeker"]');
        expect(peeker).not.toBeNull();
        await s.petMode("off");
        expect(s.pet()).toBeNull(); expect(peeker.isConnected).toBe(true);
        await s.petMode("theme");
        expect(s.doc.querySelectorAll(".milky-frog-pet")).toHaveLength(1);
        s.doc.documentElement.setAttribute("data-nb-skin", "another.theme"); await s.flush();
        expect(s.pet()).toBeNull();
        await s.petMode("always"); expect(s.pet()).not.toBeNull();
        expect(s.doc.querySelector(".milky-frog-peeker-zone")).toBeNull();
        await s.level("quiet"); expect(s.pet()).toBeNull();
        await s.level("playful"); expect(s.pet()).not.toBeNull();
        await s.preference("(prefers-reduced-motion: reduce)", true); expect(s.pet()).toBeNull();
        await s.preference("(prefers-reduced-motion: reduce)", false); expect(s.pet()).not.toBeNull();
        s.stop(); expect(s.doc.querySelector(".milky-frog-pet-lane")).toBeNull();
        expect(s.frames.size + s.timers.size).toBe(0);
    });
});

describe("书房摘录的链接显示", () => {
    test("链接文字成为标签，路径不进入显示文字", () => {
        const excerpt = "[世界观设定](project://book/设定.md) 故事从港湾开始。";
        expect(inlineLinkParts(excerpt)).toEqual([
            {text: "世界观设定", link: true},
            {text: " 故事从港湾开始。", link: false},
        ]);
        expect(inlineLinksToText(excerpt)).toBe("世界观设定 故事从港湾开始。");
    });

    test("多个链接与中文正文保持顺序", () => {
        expect(inlineLinksToText("从[港湾](a.md)到[灯塔](b.md)，清晨。"))
            .toBe("从港湾到灯塔，清晨。");
    });

    test("地址中的括号和带引号的标题不截断正文", () => {
        expect(inlineLinksToText('[港湾](资料/港湾(旧).md "沿岸 ) 城镇")起雾了。'))
            .toBe("港湾起雾了。");
        expect(inlineLinksToText("[港湾](<资料/港湾).md>)起雾了。"))
            .toBe("港湾起雾了。");
    });

    test("截断的链接和转义后的方括号按摘录原样显示", () => {
        for (const excerpt of ["[还没写完](资料/", "[未闭合", "\\[不是链接](a.md)", "普通正文"]) {
            expect(inlineLinksToText(excerpt)).toBe(excerpt);
        }
    });

    test("图片语法保持原样，链接标签内的转义恢复为文字", () => {
        expect(inlineLinksToText("![港湾](cover.png)")).toBe("![港湾](cover.png)");
        expect(inlineLinksToText("[港湾\\[旧\\]](a.md)")).toBe("港湾[旧]");
    });

    test("HTML 样式的标签仍作为纯文字返回", () => {
        expect(inlineLinkParts('[<img src=x onerror=alert(1)>](a.md)'))
            .toEqual([{text: "<img src=x onerror=alert(1)>", link: true}]);
    });
});

describe("v1.3.0 欢迎页与设置生命周期", () => {
    test("两帧解码前保持原图，悬停原位演出，按钮与灯互斥，移出立即严肃", async () => {
        const s = browserScene({decode: false}); await s.petMode("off");
        const stage = s.stage();
        expect(stage.getAttribute("aria-hidden")).toBe("true");
        s.event("pointermove", s.host(), 520, 170); await s.flush();
        expect(stage.getAttribute("data-laugh-frame")).toBe("0");
        await s.decode();
        expect(stage.getAttribute("data-laugh-frame")).toBe("1");
        await s.advance(110); expect(stage.getAttribute("data-laugh-frame")).toBe("2");
        s.event("pointermove", s.host().querySelector("button"), 520, 170); await s.flush();
        expect(stage.getAttribute("data-laugh-frame")).toBe("0");
        s.event("pointermove", s.host(), 253, 260); await s.flush();
        expect(stage.hasAttribute("data-desk-laughing")).toBe(false);
        s.event("pointermove", s.host(), 520, 170); await s.flush();
        s.event("pointerleave", s.host(), 520, 170);
        expect(stage.getAttribute("data-laugh-frame")).toBe("0");
        expect(stage.querySelector(".milky-frog-desk-sticker")).toBeNull();
        expect(s.frames.size).toBe(0);
    });

    test("台灯浅关深开，点击不抢焦点，chaotic深色关灯显示按当前帧对齐的眼睛", async () => {
        const s = browserScene({level: "chaotic"}); await s.flush();
        const button = s.host().querySelector("button"); button.focus();
        expect(s.stage().getAttribute("data-lamp-on")).toBe("false");
        s.event("click", s.host(), 253, 260); await s.flush();
        expect(s.stage().getAttribute("data-lamp-on")).toBe("true");
        expect(s.doc.activeElement).toBe(button);
        s.doc.documentElement.setAttribute("data-nb-appearance", "dark"); await s.flush();
        s.event("click", s.host(), 253, 260); await s.flush();
        expect(s.stage().hasAttribute("data-night-eyes")).toBe(true);
        expect(s.stage().querySelector('[data-desk-eye="left"]').getAttribute("transform")).toBe("translate(466 74)");
        s.event("pointermove", s.host(), 520, 170); await s.flush(); await s.advance(110);
        expect(s.stage().querySelector('[data-desk-eye="left"]').getAttribute("transform")).toBe("translate(483 65)");
        await s.level("playful");
        expect(s.stage().getAttribute("data-lamp-on")).toBe("true");
        s.event("click", s.host(), 253, 260); await s.flush();
        expect(s.stage().hasAttribute("data-night-eyes")).toBe(false);
    });

    test("仅chaotic连续2.5秒后生成贴纸，最多6张并回收，静止舞台不循环测量", async () => {
        const s = browserScene({level: "chaotic"}); await s.petMode("off");
        expect(s.frames.size).toBe(0);
        s.event("pointermove", s.host(), 520, 170); await s.flush(); await s.advance(2499);
        expect(s.stage().querySelectorAll(".milky-frog-desk-sticker")).toHaveLength(0);
        await s.advance(84);
        expect(s.stage().hasAttribute("data-laugh-second")).toBe(true);
        expect(s.stage().querySelectorAll(".milky-frog-desk-sticker").length).toBeGreaterThan(0);
        await s.advance(4000);
        expect(s.stage().querySelectorAll(".milky-frog-desk-sticker").length).toBeLessThanOrEqual(6);
        s.event("pointerleave", s.host(), 520, 170);
        expect(s.stage().querySelectorAll(".milky-frog-desk-sticker")).toHaveLength(0);
        await s.level("playful"); s.event("pointermove", s.host(), 520, 170); await s.flush(); await s.advance(4000);
        expect(s.stage().querySelectorAll(".milky-frog-desk-sticker")).toHaveLength(0);
    });

    test("无hover轻触2秒后收笑；reduced-motion只保留第2帧且无节拍计时", async () => {
        const s = browserScene({reduced: true}); await s.flush();
        expect(s.doc.documentElement.hasAttribute("data-milky-frog-dynamic")).toBe(false);
        const before = s.timers.size;
        s.event("pointermove", s.host(), 520, 170); await s.flush();
        expect(s.stage().getAttribute("data-laugh-frame")).toBe("2");
        expect(s.timers.size).toBe(before);
        s.event("pointerleave", s.host(), 520, 170);
        s.event("click", s.host(), 520, 170, "touch"); await s.flush(); await s.advance(1999);
        expect(s.stage().getAttribute("data-laugh-frame")).toBe("2");
        await s.advance(1); expect(s.stage().getAttribute("data-laugh-frame")).toBe("0");
        s.event("click", s.host(), 520, 170, "touch"); await s.flush();
        s.doc.querySelector("[data-editor-page]").dispatchEvent(new s.win.Event("scroll"));
        expect(s.stage().getAttribute("data-laugh-frame")).toBe("0");
    });

    test("quiet/总开关/对比度/换肤立即清理舞台和计时，晚解码不复活；可重新启用", async () => {
        const s = browserScene({decode: false}); await s.flush();
        s.event("pointermove", s.host(), 520, 170); await s.flush();
        await s.level("quiet"); await s.decode(); expect(s.stage()).toBeNull();
        await s.level("chaotic"); expect(s.stage()).not.toBeNull();
        await s.preference("(forced-colors: active)", true); expect(s.stage()).toBeNull();
        await s.preference("(forced-colors: active)", false); expect(s.stage()).not.toBeNull();
        await s.preference("(prefers-contrast: more)", true); expect(s.stage()).toBeNull();
        await s.preference("(prefers-contrast: more)", false);
        s.doc.documentElement.setAttribute("data-nb-skin", "nbook"); await s.flush();
        expect(s.stage()).toBeNull();
        s.doc.documentElement.setAttribute("data-nb-skin", SKIN); await s.flush(); expect(s.stage()).not.toBeNull();
        await s.enabled(false); expect(s.stage()).toBeNull();
        expect(s.timers.size).toBe(0);
        s.stop(); expect(s.frames.size).toBe(0);
        expect(s.doc.querySelector("[data-milky-frog-desk-live]")).toBeNull();
    });

    test("editor-page持久加载壳里晚挂欢迎页能发现，卸载和后台停止全部演出", async () => {
        const s = browserScene({welcome: false, level: "chaotic"}); await s.flush(); expect(s.stage()).toBeNull();
        s.doc.querySelector("[data-editor-page]").innerHTML = '<div><div data-welcome-page><button>开始</button></div></div>';
        await s.flush(); expect(s.stage()).not.toBeNull();
        s.event("pointermove", s.host(), 520, 170); await s.flush(); await s.advance(2600);
        s.blur(); expect(s.stage().getAttribute("data-laugh-frame")).toBe("0");
        expect(s.stage().querySelector(".milky-frog-desk-sticker")).toBeNull();
        const detached = s.host(); detached.remove(); await s.flush();
        expect(detached.querySelector("[data-milky-frog-desk-stage]")).toBeNull();
        expect(detached.hasAttribute("data-milky-frog-desk-live")).toBe(false);
        expect(s.timers.size).toBe(0);
    });

    test("本地真实读数跨多档只显示最高档，切档重装不重复，不按正文键盘轮询", async () => {
        const s = browserScene(); await s.flush();
        const initial = s.reads(); expect(initial).toBeGreaterThan(0);
        await s.today(1200);
        expect(s.stage().querySelector(".milky-frog-desk-bubble").textContent).toContain("+1000");
        await s.advance(3000); expect(s.stage().querySelector(".milky-frog-desk-bubble")).toBeNull();
        await s.level("chaotic");
        expect(s.stage().querySelector(".milky-frog-desk-bubble")).toBeNull();
        await s.today(2000); expect(s.stage().querySelector(".milky-frog-desk-bubble").textContent).toContain("+2000");
        const reads = s.reads();
        s.host().dispatchEvent(new s.win.KeyboardEvent("keydown", {key: "a", bubbles: true})); await s.flush();
        expect(s.reads()).toBe(reads);
    });

    test("chaotic同一只角色连戳五下融化，降到quiet立刻还原且保留官方节点", async () => {
        const s = browserScene({shelf: true, level: "chaotic"}); await s.flush();
        const official = s.doc.querySelector("neurobook-mood");
        const figure = s.doc.querySelector("[data-milky-frog-figure]");
        for (let index = 0; index < 5; index++) { figure.click(); await s.advance(100); }
        expect(figure.hasAttribute("data-frog-melted")).toBe(true);
        expect(s.doc.querySelector("[data-milky-frog-bubble]").textContent).toMatch(/戳扁|重新充气|蛋黄派/u);
        await s.advance(2700);
        expect(figure.hasAttribute("data-frog-melted")).toBe(false);
        expect(figure.hasAttribute("data-frog-recovering")).toBe(true);
        await s.advance(360);
        expect(figure.hasAttribute("data-frog-recovering")).toBe(false);
        for (let index = 0; index < 5; index++) { figure.click(); await s.advance(100); }
        expect(figure.hasAttribute("data-frog-melted")).toBe(true);
        await s.level("quiet");
        expect(s.doc.querySelector("[data-frog-melted]")).toBeNull();
        expect(s.doc.querySelector("[data-milky-frog-bubble]")).toBeNull();
        expect(s.doc.querySelector("neurobook-mood")).toBe(official);
        s.stop(); expect(s.timers.size).toBe(0);
    });
});
