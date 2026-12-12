/** 入口只协调宿主设置、主题与资源寿命；视觉与交互模块不持有用户设置写口。 */
import {settingsKey} from "@notnotype/nb-plugin-sdk/settings";
import {installAdoption} from "./adoption.js";
import {dynamicSetting, frogPreset, isActive, levelSetting, petSetting, petSizeSetting} from "./host.js";
import {interactionLevel, Milestones} from "./interaction-state.js";
import {installInteractions} from "./interactions.js";
import {milkyFrog} from "./milky-frog.js";
import {installPet} from "./pet.js";
import {installPresentation} from "./presentation.js";

export function activate(context, assetBase) {
    const doc = document;
    const win = doc.defaultView;
    const settings = context.services.require(settingsKey);
    const reduce = win.matchMedia("(prefers-reduced-motion: reduce)");
    const contrast = win.matchMedia("(prefers-contrast: more)");
    const forced = win.matchMedia("(forced-colors: active)");
    const milestones = new Milestones();
    const stopPresentation = installPresentation(doc);
    let stopInteractions = null;
    let pet = null;
    let petTheme = null;
    let adoption = null, adoptionTheme = null;
    let pendingSize = null, saveTimer = 0;
    let current = null;
    let stopped = false;

    const petSize = () => pendingSize ?? settings.get(petSizeSetting);
    // 先显示目标尺寸，等滚轮停下再写用户设置，避免触控板每移动一个像素就落盘。
    function resizePet(next) {
        if (next === petSize()) return;
        const writing = pendingSize !== null && !saveTimer;
        pendingSize = next;
        pet.setSize(next);
        if (writing) return;
        win.clearTimeout(saveTimer);
        saveTimer = win.setTimeout(savePetSize, 120);
    }
    async function savePetSize() {
        saveTimer = 0;
        // 上一笔还在写时只保留最新目标，不让宿主的旧值通知把连续滚动拉回去。
        try {
            while (!stopped) {
                const wanted = pendingSize;
                const result = await settings.update(petSizeSetting, wanted, {layer: "user"});
                if (!result.ok) {
                    console.warn("奶蛙桌宠大小未保存", result.code);
                    break;
                }
                if (pendingSize === wanted) break;
            }
        } finally {
            pendingSize = null;
            if (!stopped) pet?.setSize(petSize());
        }
    }

    function sync() {
        if (stopped) return;
        const themed = isActive(doc.documentElement);
        const enabled = settings.get(dynamicSetting) === true && !contrast.matches && !forced.matches;
        const level = interactionLevel(settings.get(levelSetting));
        const mode = settings.get(petSetting);
        const roam = enabled && !reduce.matches && level !== "quiet" && (mode === "always" || (themed && mode !== "off"));
        const nextAdoption = themed || roam ? themed : null;
        if (adoptionTheme !== nextAdoption) {
            adoption?.stop();
            adoptionTheme = nextAdoption;
            adoption = nextAdoption === null ? null : installAdoption(doc, context, frogPreset, themed);
        }
        const nextPet = roam ? themed : null;
        if (petTheme !== nextPet) {
            pet?.stop();
            petTheme = nextPet;
            pet = roam ? installPet(doc, {
                character: milkyFrog, action: adoption.action, size: petSize(), onResize: resizePet,
                minSize: petSizeSetting.declaration.schema.minimum, defaultSize: petSizeSetting.declaration.default,
            }) : null;
        }
        pet?.setSize(petSize());
        const next = enabled && themed ? `${level}/${reduce.matches}` : null;
        if (next === current) return;
        stopInteractions?.(); stopInteractions = null; current = next;
        if (enabled && themed) stopInteractions = installInteractions(doc, context.remote, {level, reducedMotion: reduce.matches, assetBase, milestones});
    }
    const releaseSettings = settings.onDidChange((keys) => {
        if (keys.has(dynamicSetting.key) || keys.has(levelSetting.key) || keys.has(petSetting.key) || keys.has(petSizeSetting.key)) sync();
    });
    const skin = new win.MutationObserver(sync);
    skin.observe(doc.documentElement, {attributes: true, attributeFilter: ["data-nb-skin", "data-nb-skin-scene", "style"]});
    reduce.addEventListener("change", sync);
    contrast.addEventListener("change", sync); forced.addEventListener("change", sync);
    sync();
    context.onStop(() => {
        stopped = true; win.clearTimeout(saveTimer); releaseSettings(); skin.disconnect(); reduce.removeEventListener("change", sync);
        contrast.removeEventListener("change", sync); forced.removeEventListener("change", sync);
        pet?.stop(); adoption?.stop(); stopInteractions?.(); stopInteractions = null; stopPresentation();
    });
    return {};
}
