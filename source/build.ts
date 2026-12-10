/** 使用发行版与 SDK 的浏览器工厂格式；入口只导出 activate，无共享模块依赖。 */
const output = new URL("../", import.meta.url).pathname;
const result = await Bun.build({
    entrypoints: [new URL("./entry.js", import.meta.url).pathname],
    outdir: output,
    naming: {entry: "browser.js"},
    target: "browser",
    format: "cjs",
    minify: true,
    banner: '{const __pluginScriptUrl=document.currentScript.src;globalThis.__NBOOK_PLUGIN_REGISTRY__.register(__pluginScriptUrl,function(module,exports,require){"use strict";',
    footer: "});}",
});
if (!result.success) {
    console.error(result.logs);
    process.exit(1);
}
console.log(result.outputs.map(file => ({path: file.path, bytes: file.size})));
