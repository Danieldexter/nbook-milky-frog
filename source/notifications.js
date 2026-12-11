const TITLES = new Set([
    "下次启动起将发送基础统计", "发送的内容有变化", "使用统计已暂时关闭",
    "Basic statistics will be sent from the next start", "What is sent has changed", "Usage statistics are turned off for now",
]);
const PROPERTIES = ["--milky-frog-toast-x", "--milky-frog-toast-y", "--milky-frog-toast-width", "--milky-frog-toast-height"];
const GAP = 12;

/** 0.19.2 没有标题 data 钩子：内容组的首个块是标题，下一个块是消息。 */
export function isStatisticsNotice(node) {
    const labelled = (node.getAttribute("aria-labelledby") ?? "").split(/\s+/u).filter(Boolean)
        .map((id) => node.ownerDocument.getElementById(id)?.textContent ?? "").join(" ");
    const first = node.querySelector(":scope > span:not([data-notification-icon]) > span:first-child");
    const fallback = first?.nextElementSibling?.matches("span.block:not([data-notification-progress], [data-notification-actions])") ? first.textContent : "";
    const title = node.querySelector("[data-notification-title]")?.textContent || labelled || node.getAttribute("aria-label") || fallback || "";
    return TITLES.has(title.trim());
}

export function clearToast(node, hadStyle) {
    node.removeAttribute("data-milky-frog-toast-safe");
    for (const name of PROPERTIES) node.style.removeProperty(name);
    if (!hadStyle && node.style.length === 0) node.removeAttribute("style");
}

function rect(node) {
    const bounds = node.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 ? bounds : null;
}
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const box = (left, top, right, bottom) => ({left, top, right, bottom, width: right - left, height: bottom - top});

function freeAreas(area, blockers) {
    let areas = [area];
    for (const obstacle of blockers) {
        const b = box(obstacle.left - GAP, obstacle.top - GAP, obstacle.right + GAP, obstacle.bottom + GAP);
        areas = areas.flatMap((a) => {
            if (!overlaps(a, b)) return [a];
            const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
            return [
                box(a.left, a.top, a.right, Math.min(a.bottom, b.top)),
                box(a.left, Math.max(a.top, b.bottom), a.right, a.bottom),
                box(a.left, top, Math.min(a.right, b.left), bottom),
                box(Math.max(a.left, b.right), top, a.right, bottom),
            ].filter((part) => part.width > 0 && part.height > 0);
        });
    }
    return areas;
}

/** 居中通知栈的 translate 会成为 fixed 子节点的包含块，坐标须换回其局部原点。 */
function fixedOrigin(node) {
    const win = node.ownerDocument.defaultView;
    for (let parent = node.parentElement; parent !== null; parent = parent.parentElement) {
        const style = win.getComputedStyle(parent);
        if ([style.transform, style.translate, style.scale, style.rotate, style.perspective, style.filter, style.backdropFilter]
            .some((value) => value && value !== "none") || /(?:layout|paint|strict|content)/u.test(style.contain)
            || /(?:transform|translate|filter|perspective)/u.test(style.willChange)) {
            const bounds = parent.getBoundingClientRect();
            return {x: bounds.left + parent.clientLeft, y: bounds.top + parent.clientTop};
        }
    }
    return {x: 0, y: 0};
}

/** 只定位原通知；原 Vue 节点、动作监听、region、inert 和焦点顺序仍归宿主。 */
export function layoutToasts(doc, notices, hosts, stacks) {
    if (notices.size === 0) return;
    const win = doc.defaultView;
    for (const [node, hadStyle] of notices) clearToast(node, hadStyle);
    const viewport = box(16, 16, Math.max(17, win.innerWidth - 16), Math.max(17, win.innerHeight - 16));
    const bounds = hosts.map((node) => ({node, bounds: rect(node)})).filter((item) => item.bounds !== null);
    if (!bounds.some(({node, bounds}) => node.matches(".acv-notice-card") && overlaps(bounds, viewport))) return;
    const blockers = bounds.filter(({node}) => node.matches([
        "[data-workbench-titlebar]", "[data-header-title]", "[data-editor-group-head]", ".markdown-toolbar",
        "[data-workbench-status-bar]", "[data-rail]", "[data-agent-composer]", ".acv-notice-card",
    ].join(", "))).map((item) => item.bounds);
    const moving = new Set();
    // 某条移出 flex 后，上方卡片会回到列底；继续核对这些原位置，直到队列稳定。
    for (let pass = 0; pass < notices.size; pass++) {
        let added = false;
        for (const node of notices.keys()) {
            if (moving.has(node)) continue;
            const bounds = rect(node);
            if (bounds === null || !blockers.some((b) => overlaps(bounds, box(b.left - GAP, b.top - GAP, b.right + GAP, b.bottom + GAP)))) continue;
            node.setAttribute("data-milky-frog-toast-safe", ""); moving.add(node); added = true;
        }
        if (!added) break;
    }
    if (moving.size === 0) return;
    for (const stack of stacks) {
        for (const node of stack.querySelectorAll(".nb-notification, [data-notification-fold]")) {
            if (moving.has(node)) continue;
            const bounds = rect(node);
            if (bounds !== null) blockers.push(bounds);
        }
    }
    const headers = bounds.filter(({node}) => node.matches("[data-workbench-titlebar], [data-header-title], [data-editor-group-head]"));
    function usable(candidate) {
        const left = Math.max(viewport.left, candidate.left), right = Math.min(viewport.right, candidate.right);
        const bottom = Math.min(viewport.bottom, candidate.bottom);
        const top = Math.min(bottom - 1, Math.max(viewport.top, candidate.top,
            ...headers.filter(({bounds}) => bounds.left < right && bounds.right > left).map(({bounds}) => bounds.bottom + GAP)));
        return box(left, top, right, bottom);
    }
    // 宽窗口先用编辑区底部，避开右栏、输入框和工具条；窄窗口在模型卡与输入框上方找空位。
    const editors = bounds.filter(({node}) => node.matches("[data-editor-content]")).map(({bounds}) => usable(bounds))
        .filter((area) => area.width >= 280 && area.height > 0).sort((a, b) => b.width - a.width);
    let areas = [];
    if (win.innerWidth >= 900) areas = editors.flatMap((area) => freeAreas(area, blockers));
    if (!areas.some((area) => area.width >= 280 && area.height >= 96)) areas = freeAreas(usable(viewport), blockers);
    const minWidth = Math.min(240, viewport.width);
    const candidates = areas.filter((area) => area.width > 0 && area.height > 0);
    candidates.sort((a, b) => {
        const readableA = a.width >= minWidth, readableB = b.width >= minWidth;
        const enoughA = a.height >= moving.size * 96 + (moving.size - 1) * 8;
        const enoughB = b.height >= moving.size * 96 + (moving.size - 1) * 8;
        return Number(readableB) - Number(readableA) || Number(enoughB) - Number(enoughA)
            || (!readableA ? b.width - a.width : 0) || b.bottom - a.bottom || b.height - a.height || b.right - a.right;
    });
    // 极矮窗口没有完整空区时也保留全部动作的滚动入口，并维持视口内的边距。
    const area = candidates[0] ?? usable(viewport);
    const width = Math.max(1, Math.min(416, area.width));
    const gap = Math.min(8, Math.max(0, area.height / (moving.size * 2)));
    const limit = Math.max(1, (area.height - gap * (moving.size - 1)) / moving.size);
    let bottom = area.bottom;
    for (const node of [...moving].reverse()) {
        const origin = fixedOrigin(node);
        const values = [area.right - width - origin.x, 0, width, limit];
        node.setAttribute("data-milky-frog-toast-safe", "");
        for (const i of [0, 2, 3]) node.style.setProperty(PROPERTIES[i], `${values[i]}px`);
        const height = Math.min(limit, Math.max(1, node.scrollHeight, node.getBoundingClientRect().height));
        node.style.setProperty(PROPERTIES[1], `${Math.max(area.top, bottom - height) - origin.y}px`);
        bottom -= height + gap;
    }
}
