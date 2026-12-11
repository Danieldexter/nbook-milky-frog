/** 入口只协调宿主设置、主题与资源寿命；视觉与交互模块不持有用户设置写口。 */
import {settingsKey} from "@notnotype/nb-plugin-sdk/settings";
import {dynamicSetting, isActive, levelSetting} from "./host.js";
import {interactionLevel, Milestones} from "./interaction-state.js";
import {installInteractions} from "./interactions.js";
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
    let current = null;
    let stopped = false;

    function sync() {
        if (stopped) return;
        const enabled = isActive(doc.documentElement) && settings.get(dynamicSetting) === true && !contrast.matches && !forced.matches;
        const level = interactionLevel(settings.get(levelSetting));
        const next = enabled ? `${level}/${reduce.matches}` : null;
        if (next === current) return;
        stopInteractions?.(); stopInteractions = null; current = next;
        if (enabled) stopInteractions = installInteractions(doc, context.remote, {level, reducedMotion: reduce.matches, assetBase, milestones});
    }
    const releaseSettings = settings.onDidChange((keys) => { if (keys.has(dynamicSetting.key) || keys.has(levelSetting.key)) sync(); });
    const skin = new win.MutationObserver(sync);
    skin.observe(doc.documentElement, {attributes: true, attributeFilter: ["data-nb-skin", "data-nb-skin-scene", "style"]});
    reduce.addEventListener("change", sync);
    contrast.addEventListener("change", sync); forced.addEventListener("change", sync);
    sync();
    context.onStop(() => {
        stopped = true; releaseSettings(); skin.disconnect(); reduce.removeEventListener("change", sync);
        contrast.removeEventListener("change", sync); forced.removeEventListener("change", sync);
        stopInteractions?.(); stopInteractions = null; stopPresentation();
    });
    return {};
}
