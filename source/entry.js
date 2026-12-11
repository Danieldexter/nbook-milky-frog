import {activate as activateBrowser} from "./browser.js";

/** 发行工厂捕获脚本 URL；本地图片始终相对插件文件，不相对宿主路由。 */
export function activate(context) {
    return activateBrowser(context, new URL("./assets/", __pluginScriptUrl).href);
}
