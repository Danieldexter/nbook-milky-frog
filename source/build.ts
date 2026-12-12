/** 使用发行版的浏览器工厂；设置端口由宿主共享，不把宿主 SDK 打入插件。 */
const output = new URL("../", import.meta.url).pathname;
const result = await Bun.build({
    entrypoints: [new URL("./entry.js", import.meta.url).pathname],
    outdir: output,
    naming: {entry: "browser.js"},
    target: "browser",
    format: "cjs",
    external: ["@notnotype/nb-plugin-sdk/settings", "@notnotype/nb-plugin-sdk/commands"],
    minify: true,
    banner: '{const __pluginScriptUrl=document.currentScript.src;globalThis.__NBOOK_PLUGIN_REGISTRY__.register(__pluginScriptUrl,function(module,exports,require){"use strict";',
    footer: "});}",
});
if (!result.success) {
    console.error(result.logs);
    process.exit(1);
}
console.log(result.outputs.map(file => ({path: file.path, bytes: file.size})));
