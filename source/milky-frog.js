import walker from "../assets/MilkyFrogWalker.svg" with {type: "text"};
import {svgNode} from "./svg.js";

/** 角色只提供外观和交互提示，动作由 assets/MilkyFrogWalker.css 响应。 */
export function milkyFrog(doc) {
    const button = doc.createElement("button");
    button.className = "milky-frog-pet";
    button.title = doc.documentElement.lang.startsWith("en") ? "Pet · Double-tap to laugh · Drag to move · ⌘/Ctrl + scroll to resize" : "摸摸奶蛙 · 连点两下大笑 · 拖动挪窝 · ⌘/Ctrl + 滚轮缩放";
    button.setAttribute("aria-label", button.title);
    button.append(svgNode(doc, walker));
    return button;
}
