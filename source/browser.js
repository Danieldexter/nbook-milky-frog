/** 入口只协调宿主设置、主题与资源寿命；视觉与交互模块不持有用户设置写口。 */
import {settingsKey} from "@notnotype/nb-plugin-sdk/settings";
import {dynamicSetting, isActive} from "./host.js";
import {installInteractions} from "./interactions.js";
import {installPresentation} from "./presentation.js";

export function activate(context) {
    const doc = document;
    const win = doc.defaultView;
    const settings = context.services.require(settingsKey);
    const reduce = win.matchMedia("(prefers-reduced-motion: reduce)");
    const stopPresentation = installPresentation(doc);
    let stopInteractions = null;
    let stopped = false;

    function sync() {
        if (stopped) return;
        const enabled = isActive(doc.documentElement) && settings.get(dynamicSetting) === true && !reduce.matches;
        if (enabled && stopInteractions === null) stopInteractions = installInteractions(doc, context.remote);
        else if (!enabled && stopInteractions !== null) { stopInteractions(); stopInteractions = null; }
    }
    const releaseSettings = settings.onDidChange((keys) => { if (keys.has(dynamicSetting.key)) sync(); });
    const skin = new win.MutationObserver(sync);
    skin.observe(doc.documentElement, {attributes: true, attributeFilter: ["data-nb-skin", "data-nb-skin-scene", "style"]});
    reduce.addEventListener("change", sync);
    sync();
    context.onStop(() => {
        stopped = true; releaseSettings(); skin.disconnect(); reduce.removeEventListener("change", sync);
        stopInteractions?.(); stopInteractions = null; stopPresentation();
    });
    return {};
}
