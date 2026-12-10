/** 只解析插件内固定 SVG，不拼接用户文本、路径或宿主 HTML。 */
export function svgNode(doc, source) {
    const parsed = new doc.defaultView.DOMParser().parseFromString(source, "image/svg+xml");
    const svg = doc.importNode(parsed.documentElement, true);
    svg.setAttribute("focusable", "false");
    svg.setAttribute("aria-hidden", "true");
    return svg;
}

export function visible(node) {
    if (!node?.isConnected) return false;
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0
        && rect.top < node.ownerDocument.defaultView.innerHeight && rect.left < node.ownerDocument.defaultView.innerWidth;
}
