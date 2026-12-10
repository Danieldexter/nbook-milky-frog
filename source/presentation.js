/** 宿主仍持有原节点；这里的书卡/摘录副本、探头留白和 Toast 几何标记都能完整撤回。 */
import peekerSvg from "../assets/MilkyFrogPeeker.svg" with {type: "text"};
import {isActive} from "./host.js";
import {inlineLinkParts} from "./inline-links.js";
import {svgNode} from "./svg.js";

const SOURCE = "data-milky-frog-source";
const VIEW = "data-milky-frog-view";
const EXCERPTS = ".shelf-desk__piece-excerpt:not([data-milky-frog-view])";
const TEXT_CONTAINERS = "[data-book-card], [data-shelf-recent], [data-notification-stack]";
const STRUCTURE = `${TEXT_CONTAINERS}, .markdown-control-root, .acv-notice-card`;

export function installPresentation(doc) {
    const root = doc.documentElement;
    const win = doc.defaultView;
    const books = new Map();
    const excerpts = new Map();
    const excerptText = new WeakMap();
    const peekers = new Map();
    const stacks = new Set();
    const measured = new Set();
    let active = false;
    let stopped = false;
    let frame = 0;

    function clearStack(stack) {
        stack.removeAttribute("data-milky-frog-toast-safe");
        stack.style.removeProperty("--milky-frog-toast-bottom");
        stack.style.removeProperty("--milky-frog-toast-height");
    }
    function layout() {
        frame = 0;
        if (stopped || !active) return;
        for (const [host, zone] of peekers) {
            const bounds = host.getBoundingClientRect();
            zone.hidden = bounds.height < 240 || bounds.width < 360;
        }
        const cards = [...doc.querySelectorAll(".acv-notice-card")].map((card) => card.getBoundingClientRect())
            .filter((bounds) => bounds.width > 0 && bounds.height > 0);
        for (const stack of stacks) {
            clearStack(stack);
            const bounds = stack.getBoundingClientRect();
            const blockers = cards.filter((card) => bounds.left < card.right && bounds.right > card.left && bounds.bottom > card.top && bounds.top < card.bottom);
            if (blockers.length === 0) continue;
            const top = Math.min(...blockers.map((card) => card.top)) - 12;
            stack.style.setProperty("--milky-frog-toast-bottom", `${Math.ceil(win.innerHeight - top)}px`);
            stack.style.setProperty("--milky-frog-toast-height", `${Math.max(48, Math.floor(top - 48))}px`);
            stack.setAttribute("data-milky-frog-toast-safe", "");
        }
    }
    function requestLayout() { if (frame === 0) frame = win.requestAnimationFrame(layout); }
    const resizeObserver = new win.ResizeObserver(requestLayout);
    function syncGeometry() {
        const next = new Set(doc.querySelectorAll(".markdown-control-root, .acv-notice-card, [data-notification-stack], [data-agent-composer]"));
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
        requestLayout();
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
        for (const stack of stacks) clearStack(stack);
        stacks.clear();
        resizeObserver.disconnect(); measured.clear();
        win.cancelAnimationFrame(frame); frame = 0;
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
            if (!source.isConnected || !source.matches(EXCERPTS)) removeExcerpt(source, view);
        }
        for (const source of doc.querySelectorAll(EXCERPTS)) {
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
        for (const [host, zone] of peekers) {
            if (!host.isConnected || zone.parentElement !== host) { zone.remove(); peekers.delete(host); }
        }
        for (const host of doc.querySelectorAll(".markdown-control-root")) {
            if (peekers.has(host)) continue;
            const zone = doc.createElement("div");
            zone.className = "milky-frog-peeker-zone";
            zone.setAttribute(VIEW, "peeker");
            zone.append(svgNode(doc, peekerSvg));
            host.append(zone); peekers.set(host, zone);
        }
        for (const stack of stacks) {
            if (!stack.isConnected) { clearStack(stack); stacks.delete(stack); }
        }
        for (const stack of doc.querySelectorAll("[data-notification-stack]")) stacks.add(stack);
        syncGeometry();
    }
    function relevant(records) {
        return records.some((record) => {
            const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
            if (target?.closest(TEXT_CONTAINERS)) return true;
            return [...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === 1 && (node.matches(STRUCTURE) || node.querySelector(STRUCTURE)));
        });
    }
    function refresh() {
        contentObserver.disconnect();
        if (stopped) return;
        active = isActive(root);
        if (!active) clear();
        else { reconcile(); contentObserver.observe(root, {childList: true, characterData: true, subtree: true}); }
    }
    const contentObserver = new win.MutationObserver((records) => { if (relevant(records)) refresh(); });
    const skinObserver = new win.MutationObserver(() => { if (active !== isActive(root)) refresh(); });
    skinObserver.observe(root, {attributes: true, attributeFilter: ["data-nb-skin", "data-nb-skin-scene", "style"]});
    win.addEventListener("resize", requestLayout, {passive: true});
    refresh();
    return () => {
        stopped = true; skinObserver.disconnect(); contentObserver.disconnect();
        win.removeEventListener("resize", requestLayout); clear();
    };
}
