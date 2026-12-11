/**
 * 两层监听共用宿主骨架：已挂载界面只订阅端点的祖先链与槽的直接子节点。
 * 异步槽在根出现前临时深入，Markdown 正文、AI blocks 和局部文字由各自边界隔开。
 */
const HOSTS = [
    "#app", ".nb-workbench-page", ".bookshelf-page", ".bookshelf-page__column", "[data-shelf-desk]", "[data-shelf-cards]", "[data-book-card]",
    "[data-shelf-recent]", "[data-shelf-stats]", "[data-shelf-mascot]", "[data-notification-stack]",
    ".workbench-shell-host", ".workbench-shell", "[data-shell-titlebar]", "[data-workbench-surface]", ".workbench-surface__content-clip", "[data-panel-name]", "[data-rail]",
    "[data-workbench-titlebar]", "[data-workbench-status-bar]", "[data-titlebar-layout]",
    "[data-tool-view]", "[data-tool-entry]", "[data-header-title]", "[data-editor-group]",
    "[data-editor-group-head]", "[data-editor-content]", "[data-editor-kind]", "[data-editor-prose]", "[data-editor-page]", "[data-welcome-page]", ".markdown-control-root", ".markdown-toolbar",
    ".milky-frog-peeker-zone", ".agent-conversation-view", ".acv-stream__content",
    "[data-agent-composer]", ".acv-composer__frame", ".acv-notice-card", "[data-agent-status]",
    ".acv-status__left", "[data-status-reminders]", "[data-status-phase]", '[data-workbench-item="nbook.stats.today"]',
].join(", ");
const LEAVES = '[data-book-card], [data-shelf-recent], [data-shelf-stats], [data-shelf-mascot], [data-notification-stack], [data-editor-prose], [data-welcome-page], [data-workbench-item="nbook.stats.today"], .markdown-control-root, .milky-frog-peeker-zone, .acv-notice-card';
const SLOTS = [
    [".workbench-surface__content-clip", ".agent-conversation-view, [data-editor-group], [data-editor-group-head], [data-editor-content], [data-rail]"],
    ["[data-editor-kind]", ".markdown-control-root, [data-editor-prose], [data-editor-control]"],
    ["[data-editor-page]", "[data-welcome-page]"],
];
const shared = new WeakMap();

export function watchStructure(doc, changed) {
    let state = shared.get(doc);
    if (state === undefined) {
        const nodes = new Set(doc.querySelectorAll(HOSTS));
        const clients = new Set();
        const observer = new doc.defaultView.MutationObserver((records) => {
            let dirty = false;
            for (const node of nodes) {
                if (node.isConnected) continue;
                nodes.delete(node); dirty = true;
            }
            // 重绑前一并消费仍在队列里的结构变化，不能丢掉同批更新的另一个挂载槽。
            for (const record of [...records, ...observer.takeRecords()]) {
                if (record.target.matches(".acv-stream__content")) dirty = true;
                for (const added of record.addedNodes) {
                    if (added.nodeType !== 1) continue;
                    const found = [
                        ...(added.matches(HOSTS) ? [added] : []),
                        ...added.querySelectorAll(HOSTS),
                    ];
                    for (const node of found) { nodes.add(node); dirty = true; }
                }
            }
            if (!dirty) return;
            bind();
            for (const client of clients) client();
        });
        function bind() {
            observer.disconnect();
            const parents = new Set([doc.body]);
            const pending = new Set();
            for (const node of nodes) {
                if (!node.matches(LEAVES) || node.matches(".markdown-control-root")) parents.add(node);
                // 异步组件可在多层持久 wrapper 的末端挂载；根出现后立即撤掉槽上的 subtree。
                if (SLOTS.some(([slot, ready]) => node.matches(slot) && node.querySelector(ready) === null)) pending.add(node);
                for (let parent = node.parentElement; parent !== null; parent = parent.parentElement) {
                    if (parent === doc.documentElement) break;
                    // 一个端点在另一个端点的内容区里时，不沿内容区向内扩张。
                    if (parent.matches(LEAVES)) break;
                    parents.add(parent);
                }
            }
            for (const parent of parents) observer.observe(parent, {childList: true, subtree: pending.has(parent)});
        }
        bind();
        state = {nodes, clients, observer};
        shared.set(doc, state);
    }
    state.clients.add(changed);
    return {
        nodes(selector) { return [...state.nodes].filter((node) => node.isConnected && node.matches(selector)); },
        stop() {
            state.clients.delete(changed);
            if (state.clients.size !== 0) return;
            state.observer.disconnect(); state.nodes.clear(); shared.delete(doc);
        },
    };
}
