/**
 * 0.19.2 的主题 API 不提供书卡/摘录渲染入口。原节点保持由宿主 Vue 持有，
 * 这里只添加同一交互容器内的纯文本显示层；切走皮肤或入口停止时完整撤回。
 * 无服务依赖，不访问作品、设置、存储或网络。
 */
const SKIN = "danieldexter.milky-frog.study";
const SOURCE = "data-milky-frog-source";
const VIEW = "data-milky-frog-view";
const STATISTICS = "data-milky-frog-statistics";
// 来自发行版 nbook.telemetry 的 zh-CN / en-US 消息目录，只识别首次统计告知。
const STATISTICS_TITLES = new Set([
    "下次启动起将发送基础统计",
    "Basic statistics will be sent from the next start",
]);
const EXCERPTS = ".shelf-desk__piece-excerpt:not([data-milky-frog-view])";
const RELEVANT = `[data-book-card], [data-shelf-recent], [data-notification-stack]`;

/** 只消去完整的 Markdown 行内链接地址；残缺的摘录与其它 Markdown 原样保留。 */
export function inlineLinksToText(input) {
    let output = "";
    let cursor = 0;
    while (cursor < input.length) {
        if (input[cursor] === "\\") {
            output += input.slice(cursor, cursor + 2);
            cursor += 2;
            continue;
        }
        if (input[cursor] !== "[" || input[cursor - 1] === "!") {
            output += input[cursor++];
            continue;
        }
        let labelEnd = cursor + 1;
        let brackets = 1;
        for (; labelEnd < input.length && brackets > 0; labelEnd++) {
            if (input[labelEnd] === "\\") labelEnd++;
            else if (input[labelEnd] === "[") brackets++;
            else if (input[labelEnd] === "]") brackets--;
        }
        if (brackets !== 0 || input[labelEnd] !== "(") {
            output += input[cursor++];
            continue;
        }
        let end = labelEnd + 1;
        let parentheses = 1;
        let quote = "";
        let angle = false;
        for (; end < input.length && parentheses > 0; end++) {
            const char = input[end];
            if (char === "\\") end++;
            else if (quote !== "") { if (char === quote) quote = ""; }
            else if (angle) { if (char === ">") angle = false; }
            else if (char === "<" && end === labelEnd + 1) angle = true;
            else if ((char === '"' || char === "'") && /\s/u.test(input[end - 1])) quote = char;
            else if (char === "(") parentheses++;
            else if (char === ")") parentheses--;
        }
        if (parentheses !== 0) {
            output += input[cursor++];
            continue;
        }
        output += input.slice(cursor + 1, labelEnd - 1).replace(/\\([\[\]()\\])/gu, "$1");
        cursor = end;
    }
    return output;
}

function isActive(root) {
    const id = root.getAttribute("data-nb-skin");
    return id === SKIN || (id === null && root.hasAttribute("data-nb-skin-scene")
        && (root.getAttribute("style") ?? "").includes("/danieldexter.milky-frog/files/"));
}

/** 仅操作自有 span/标记；隐藏的原节点仍是宿主更新的唯一来源。 */
export function installPresentation(doc) {
    const root = doc.documentElement;
    const Observer = doc.defaultView.MutationObserver;
    const books = new Map();
    const excerpts = new Map();
    const notices = new Set();
    let active = false;
    let stopped = false;

    function span(kind, className) {
        const node = doc.createElement("span");
        node.setAttribute(VIEW, kind);
        node.className = className;
        return node;
    }

    function removeBook(source, record) {
        source.removeAttribute(SOURCE);
        record.badge.remove();
        record.time.remove();
        books.delete(source);
    }

    function removeExcerpt(source, view) {
        source.removeAttribute(SOURCE);
        view.remove();
        excerpts.delete(source);
    }

    function clear() {
        for (const [source, record] of books) removeBook(source, record);
        for (const [source, view] of excerpts) removeExcerpt(source, view);
        for (const notice of notices) notice.removeAttribute(STATISTICS);
        notices.clear();
    }

    function reconcile() {
        for (const [source, record] of books) {
            if (!source.isConnected || !record.card.contains(source) || !source.matches(".book-card__running")) removeBook(source, record);
        }
        for (const card of doc.querySelectorAll("[data-book-card]")) {
            const source = card.querySelector(".book-card__foot > .book-card__running");
            const title = card.querySelector(".book-card__title");
            if (source === null || title === null) continue;
            let record = books.get(source);
            if (record === undefined) {
                record = {card, badge: span("badge", "milky-frog-open-badge"), time: span("time", "milky-frog-book-time")};
                books.set(source, record);
                source.setAttribute(SOURCE, "running");
            }
            // 发行版 when() 可含多个分隔符；最后一段始终是宿主翻译的打开状态。
            const raw = source.textContent ?? "";
            const split = raw.lastIndexOf(" · ");
            const label = split < 0 ? raw : raw.slice(split + 3);
            const time = split < 0 ? "" : raw.slice(0, split);
            if (record.badge.textContent !== label) record.badge.textContent = label;
            if (record.time.textContent !== time) record.time.textContent = time;
            record.time.hidden = time === "";
            if (title.nextSibling !== record.badge) title.after(record.badge);
            if (source.nextSibling !== record.time) source.after(record.time);
        }
        for (const [source, view] of excerpts) {
            if (!source.isConnected || !source.matches(EXCERPTS)) removeExcerpt(source, view);
        }
        for (const source of doc.querySelectorAll(EXCERPTS)) {
            const raw = source.textContent ?? "";
            const text = inlineLinksToText(raw);
            let view = excerpts.get(source);
            if (text === raw) {
                if (view !== undefined) removeExcerpt(source, view);
                continue;
            }
            if (view === undefined) {
                view = span("excerpt", "shelf-desk__piece-excerpt");
                excerpts.set(source, view);
                source.setAttribute(SOURCE, "excerpt");
            }
            // 用户文本只进入 textContent：地址、HTML 和事件属性都不会变成 DOM。
            if (view.textContent !== text) view.textContent = text;
            if (source.nextSibling !== view) source.after(view);
        }
        for (const notice of notices) {
            if (!notice.isConnected) { notice.removeAttribute(STATISTICS); notices.delete(notice); }
        }
        for (const notice of doc.querySelectorAll("[data-notification-stack] .nb-notification")) {
            const title = notice.querySelector(".font-medium")?.textContent?.trim() ?? "";
            if (notice.classList.contains("nb-notification--info") && STATISTICS_TITLES.has(title)) {
                notice.setAttribute(STATISTICS, "");
                notices.add(notice);
            } else {
                notice.removeAttribute(STATISTICS);
                notices.delete(notice);
            }
        }
    }

    function relevant(records) {
        return records.some((record) => {
            const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
            if (target?.closest(RELEVANT)) return true;
            return [...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === 1
                && (node.matches(RELEVANT) || node.querySelector(RELEVANT)));
        });
    }

    // 更新期间停观察，避免自有显示层反过来触发观察器；每次都读宿主的当前节点。
    function refresh() {
        contentObserver.disconnect();
        if (stopped) return;
        const next = isActive(root);
        if (!next) clear();
        else {
            reconcile();
            contentObserver.observe(root, {childList: true, characterData: true, subtree: true});
        }
        active = next;
    }

    const contentObserver = new Observer((records) => { if (relevant(records)) refresh(); });
    const skinObserver = new Observer(() => { if (active !== isActive(root)) refresh(); });
    skinObserver.observe(root, {attributes: true, attributeFilter: ["data-nb-skin", "data-nb-skin-scene", "style"]});
    refresh();
    return () => {
        stopped = true;
        skinObserver.disconnect();
        contentObserver.disconnect();
        clear();
    };
}

/** 发行版插件加载器的浏览器工厂只要求导出 activate；清单负责激活时机。 */
export function activate(context) {
    context.onStop(installPresentation(document));
    return {};
}
