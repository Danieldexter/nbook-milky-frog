/** 宿主仍持有原节点；这里的书卡/摘录副本、探头留白和 Toast 几何标记都能完整撤回。 */
import peekerSvg from "../assets/MilkyFrogPeeker.svg" with {type: "text"};
import {isActive} from "./host.js";
import {inlineLinkParts} from "./inline-links.js";
import {clearToast, isStatisticsNotice, layoutToasts} from "./notifications.js";
import {watchStructure} from "./structure.js";
import {svgNode} from "./svg.js";

const SOURCE = "data-milky-frog-source";
const VIEW = "data-milky-frog-view";
const EXCERPTS = ".shelf-desk__piece-excerpt:not([data-milky-frog-view])";
const TEXT_CONTAINERS = "[data-book-card], [data-shelf-recent], [data-notification-stack]";
const GEOMETRY = ".markdown-control-root, .acv-notice-card, [data-agent-composer], [data-notification-stack], [data-header-title], [data-workbench-titlebar], [data-workbench-status-bar], [data-editor-group-head], [data-editor-content], .markdown-toolbar, [data-rail], [data-panel-name]";

export function installPresentation(doc) {
    const root = doc.documentElement;
    const win = doc.defaultView;
    const books = new Map();
    const excerpts = new Map();
    const excerptText = new WeakMap();
    const peekers = new Map();
    const stacks = new Set();
    const notices = new Map();
    const measured = new Set();
    const containers = new Set();
    const dirty = new Set();
    let structure = null;
    let structureDirty = false;
    let active = false;
    let stopped = false;
    let frame = 0;

    function layout() {
        if (stopped || !active) return;
        for (const [host, zone] of peekers) {
            const bounds = host.getBoundingClientRect();
            zone.hidden = bounds.height < 240 || bounds.width < 360;
        }
        layoutToasts(doc, notices, [...measured], stacks);
    }
    function requestLayout() {
        if (frame === 0 && active && !stopped) frame = win.requestAnimationFrame(flush);
    }
    const resizeObserver = new win.ResizeObserver(requestLayout);
    function syncGeometry() {
        const next = new Set(structure.nodes(GEOMETRY));
        for (const node of measured) {
            if (next.has(node)) continue;
            resizeObserver.unobserve(node);
            measured.delete(node);
        }
        for (const node of next) {
            if (measured.has(node)) continue;
            resizeObserver.observe(node);
            measured.add(node);
        }
    }
    function span(kind, className) {
        const node = doc.createElement("span");
        node.setAttribute(VIEW, kind);
        node.className = className;
        return node;
    }
    function removeBook(source, record) {
        source.removeAttribute(SOURCE);
        record.badge.remove(); record.time.remove(); books.delete(source);
    }
    function removeExcerpt(source, view) { source.removeAttribute(SOURCE); view.remove(); excerpts.delete(source); }
    function clear() {
        for (const [source, record] of books) removeBook(source, record);
        for (const [source, view] of excerpts) removeExcerpt(source, view);
        for (const zone of peekers.values()) zone.remove();
        peekers.clear();
        for (const [node, hadStyle] of notices) clearToast(node, hadStyle);
        notices.clear();
        stacks.clear();
        contentObserver.disconnect(); containers.clear(); dirty.clear();
        structure?.stop(); structure = null; structureDirty = false;
        resizeObserver.disconnect(); measured.clear();
        win.cancelAnimationFrame(frame); frame = 0;
    }
    function reconcile(container) {
        for (const [source, record] of books) {
            if (!source.isConnected || !record.card.contains(source) || !source.matches(".book-card__running")) removeBook(source, record);
        }
        for (const card of container.matches("[data-book-card]") ? [container] : []) {
            const source = card.querySelector(".book-card__foot > .book-card__running");
            const title = card.querySelector(".book-card__title");
            if (source === null || title === null) continue;
            let record = books.get(source);
            if (record === undefined) {
                record = {card, badge: span("badge", "milky-frog-open-badge"), time: span("time", "milky-frog-book-time")};
                books.set(source, record); source.setAttribute(SOURCE, "running");
            }
            // when() 可含多个分隔符，最后一段始终是宿主翻译的打开状态。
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
            if (!source.isConnected || !source.matches(EXCERPTS) || source.closest("[data-shelf-recent]") === null) removeExcerpt(source, view);
        }
        for (const source of container.matches("[data-shelf-recent]") ? container.querySelectorAll(EXCERPTS) : []) {
            const raw = source.textContent ?? "";
            const parts = inlineLinkParts(raw);
            let view = excerpts.get(source);
            if (!parts.some((part) => part.link)) {
                if (view !== undefined) removeExcerpt(source, view);
                continue;
            }
            if (view === undefined) {
                view = span("excerpt", "shelf-desk__piece-excerpt");
                excerpts.set(source, view); source.setAttribute(SOURCE, "excerpt");
            }
            if (excerptText.get(view) !== raw) {
                const fragment = doc.createDocumentFragment();
                for (const part of parts) {
                    const piece = doc.createElement("span");
                    if (part.link) piece.className = "milky-frog-excerpt-link";
                    piece.textContent = part.text; fragment.append(piece);
                }
                view.replaceChildren(fragment); excerptText.set(view, raw);
            }
            if (source.nextSibling !== view) source.after(view);
        }
        if (container.matches("[data-notification-stack]")) {
            for (const node of container.querySelectorAll(".nb-notification")) {
                if (!isStatisticsNotice(node) || notices.has(node)) continue;
                notices.set(node, node.hasAttribute("style"));
            }
        }
    }
    function changed(records) {
        for (const record of records) {
            const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
            if (target?.closest(`[${VIEW}]`)) continue;
            const nodes = [...record.addedNodes, ...record.removedNodes];
            if (nodes.length > 0 && nodes.every((node) => node.nodeType === 1 && node.hasAttribute(VIEW))) continue;
            const container = target?.closest(TEXT_CONTAINERS);
            if (container !== null && container !== undefined) dirty.add(container);
        }
        if (dirty.size > 0) requestLayout();
    }
    function syncStructure() {
        structureDirty = false;
        const next = new Set(structure.nodes(TEXT_CONTAINERS));
        contentObserver.disconnect();
        for (const node of next) {
            if (!containers.has(node)) dirty.add(node);
            contentObserver.observe(node, {childList: true, characterData: true, subtree: true,
                attributes: true, attributeFilter: ["class", "aria-label", "aria-labelledby"]});
        }
        containers.clear(); for (const node of next) containers.add(node);
        for (const [source, record] of books) if (!source.isConnected) removeBook(source, record);
        for (const [source, view] of excerpts) if (!source.isConnected) removeExcerpt(source, view);
        for (const [host, zone] of peekers) {
            if (!host.isConnected || zone.parentElement !== host) { zone.remove(); peekers.delete(host); }
        }
        for (const host of structure.nodes(".markdown-control-root")) {
            if (peekers.has(host)) continue;
            const zone = doc.createElement("div");
            zone.className = "milky-frog-peeker-zone"; zone.setAttribute(VIEW, "peeker");
            zone.append(svgNode(doc, peekerSvg)); host.append(zone); peekers.set(host, zone);
        }
        stacks.clear();
        for (const stack of structure.nodes("[data-notification-stack]")) stacks.add(stack);
        syncGeometry();
    }
    function flush() {
        frame = 0;
        if (stopped || !active) return;
        if (structureDirty) syncStructure();
        for (const container of dirty) if (container.isConnected) reconcile(container);
        dirty.clear();
        for (const [node, hadStyle] of notices) {
            if (node.isConnected && node.closest("[data-notification-stack]") !== null && isStatisticsNotice(node)) continue;
            clearToast(node, hadStyle); notices.delete(node);
        }
        layout();
    }
    function refresh() {
        if (stopped) return;
        active = isActive(root);
        if (!active) { clear(); return; }
        structure = watchStructure(doc, () => { structureDirty = true; requestLayout(); });
        structureDirty = true;
        requestLayout();
    }
    const contentObserver = new win.MutationObserver(changed);
    const skinObserver = new win.MutationObserver(() => { if (active !== isActive(root)) refresh(); });
    skinObserver.observe(root, {attributes: true, attributeFilter: ["data-nb-skin", "data-nb-skin-scene", "style"]});
    win.addEventListener("resize", requestLayout, {passive: true});
    refresh();
    return () => {
        stopped = true; skinObserver.disconnect();
        win.removeEventListener("resize", requestLayout); clear();
    };
}
