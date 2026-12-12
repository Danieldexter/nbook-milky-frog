import {bindBot} from "./bot-link.js";
import {watchStructure} from "./structure.js";

/** 书房没有可指定联系人的消息视图。只在作品窗口打开主对话，不接管书房原来的看板娘。 */
export function installAdoption(doc, context, preset, themed) {
    const en = doc.documentElement.lang.startsWith("en");
    const name = en ? "Milky Frog" : preset.declaration.name;
    const notices = en ? {
        unsupported: "Update NeuroBook to adopt, or choose Milky Frog Study in a new chat.",
        offline: "Bot list unavailable. Retry.", missing: "Preset unavailable. Check the plugin and restart NeuroBook.",
        failed: "Could not adopt. Check Bot settings.", uncertain: "Check Bot settings before retrying.",
        openFailed: "Open Messages to check this bot.", adopted: "Adopted!",
    } : {
        unsupported: "请升级 NeuroBook 后领养，或在新对话里选择「奶蛙助手（书房）」。",
        offline: "暂时读不到联系人，请重试。", missing: "找不到奶蛙预设，请检查插件并重启 NeuroBook。",
        failed: "领养失败，请检查 Bot 设置。", uncertain: "领养结果未确认，请先检查 Bot 设置。",
        openFailed: "无法打开对话，请在「消息」中查看。", adopted: "已领养！",
    };
    const shortNotices = en ? {
        unsupported: "Update NeuroBook", offline: "Retry connection", missing: "Check plugin", failed: "Check Bot settings",
        uncertain: "Check Bot settings", openFailed: "Check Messages", adopted: "Adopted!",
    } : {
        unsupported: "请升级 NeuroBook", offline: "请重试连接", missing: "请检查插件", failed: "请检查 Bot 设置",
        uncertain: "请先核对 Bot 设置", openFailed: "请在消息中查看", adopted: "已领养！",
    };
    const controls = new Map();
    let state = {kind: "loading", bot: null}, pending = false, stopped = false;
    function render({button, status, shelf, compact}) {
        const {bot, kind} = state;
        const waiting = pending || kind === "loading";
        const label = waiting ? (en ? "Please wait…" : "请稍候…")
            : kind === "offline" ? (en ? "Retry" : "重试连接")
            : kind === "unsupported" ? (en ? "How to adopt" : "如何领养奶蛙？")
            : !bot ? (en ? `Adopt ${name}` : `领养${name}`)
            : shelf ? (en ? "Adopted" : "已领养") : (en ? "Chat" : "和奶蛙聊天");
        if (button.textContent !== label) button.textContent = label;
        button.setAttribute("aria-disabled", String(waiting || (shelf && !!bot)));
        button.title = bot ? (en ? `Chat with ${bot.name}` : `与「${bot.name}」聊天`) : label;
        if (shelf && bot) {
            button.title = en ? `Open a project and find ${bot.name} in Messages.` : `打开作品，在「消息」中找「${bot.name}」。`;
            status.textContent = button.title;
        } else if (kind === "offline") status.textContent = (compact ? shortNotices : notices).offline;
        if (compact) button.setAttribute("aria-label", button.title);
    }
    function makeControl(shelf = false, compact = false) {
        const root = doc.createElement("span");
        root.className = "milky-frog-adoption";
        const button = doc.createElement("button");
        button.type = "button"; button.setAttribute("data-milky-frog-adopt", "");
        const status = doc.createElement("span"); status.setAttribute("role", "status");
        root.append(button, status);
        const control = {root, button, status, shelf, compact};
        button.onclick = async () => {
            if (stopped || !root.isConnected || button.getAttribute("aria-disabled") === "true") return;
            pending = true; update();
            const notice = await binding.run();
            if (stopped) return;
            pending = false; update();
            if (notice && !(shelf && state.bot)) {
                status.textContent = (compact ? shortNotices : notices)[notice];
            }
        };
        render(control);
        return control;
    }
    const pet = makeControl(false, true);
    function update(next = state) {
        const reset = state.bot?.id !== next.bot?.id || state.kind !== next.kind || pending;
        state = next;
        for (const control of [pet, ...controls.values()]) {
            if (reset) control.status.textContent = "";
            render(control);
        }
    }
    const binding = bindBot(context, preset, update, doc.defaultView.navigator.locks);
    function sync() {
        for (const [host, control] of controls) {
            if (host.isConnected && control.root.isConnected) continue;
            control.root.remove(); controls.delete(host);
        }
        for (const host of structure.nodes("[data-shelf-desk], [data-welcome-page]")) {
            if (controls.has(host)) continue;
            const shelf = host.hasAttribute("data-shelf-desk");
            const anchor = shelf ? host : host.querySelector("[data-welcome-new-chapter]");
            if (!anchor) continue;
            const control = makeControl(shelf);
            controls.set(host, control);
            if (shelf) anchor.append(control.root);
            else anchor.after(control.root);
        }
    }
    const structure = themed ? watchStructure(doc, sync) : null;
    if (structure) sync();
    return {
        action: pet.root,
        stop() {
            stopped = true; binding.stop(); structure?.stop(); pet.root.remove();
            for (const control of controls.values()) control.root.remove();
            controls.clear();
        },
    };
}
