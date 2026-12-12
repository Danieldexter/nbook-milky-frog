import {mountDeskPet} from "./desk-pet/index.js";
import {watchStructure} from "./structure.js";
import {visible} from "./svg.js";

/** 工作台持有唯一浮层。切换章节或分栏时保留位置，不把桌宠尺寸传给编辑器。 */
export function installPet(doc, options) {
    const lane = doc.createElement("div");
    lane.className = "milky-frog-pet-lane";
    let surface = null, status = null, pet = null;
    let size = options.size;
    function writing(event) {
        const prose = event.target.closest?.("[data-editor-prose]");
        if (prose) pet.writing(prose);
    }
    function readingArea() {
        const panes = structure.nodes("[data-editor-prose]").filter(visible);
        return panes.find(node => node.closest("[data-editor-group-active]")) ?? panes[0];
    }
    function inset() { lane.style.bottom = `${status?.offsetHeight ?? 0}px`; }
    const resize = new doc.defaultView.ResizeObserver(inset);
    function unmount() {
        surface?.removeEventListener("input", writing, true);
        resize.disconnect();
        pet?.stop(); lane.remove();
        surface = status = pet = null;
    }
    function sync() {
        const host = structure.nodes("[data-workbench-surface]")[0];
        if (host !== surface || !lane.isConnected) {
            unmount();
            if (!host) return;
            surface = host;
            surface.append(lane);
            pet = mountDeskPet(lane, {...options, size, readingArea});
            surface.addEventListener("input", writing, true);
        }
        const bar = structure.nodes("[data-workbench-status-bar]").find(node => surface.contains(node));
        if (bar !== status) {
            resize.disconnect(); status = bar;
            if (bar) resize.observe(bar);
            inset();
        }
    }
    const structure = watchStructure(doc, sync);
    sync();
    return {
        setSize(next) { size = next; pet?.setSize(next); },
        stop() { structure.stop(); unmount(); },
    };
}
