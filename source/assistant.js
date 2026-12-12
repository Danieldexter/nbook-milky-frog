import {defineProfile, PROFILES_POINT, Tag} from "@notnotype/nb-plugin-sdk/agent";
import manifest from "../package.json" with {type: "json"};
import persona from "../presets/milky-frog/persona.md" with {type: "text"};

export function activate() {
    const {id, declaration} = manifest.entries.server.contributes.find(item => item.capability === PROFILES_POINT);
    const {name, description, tools} = declaration;
    const profile = defineProfile({
        id, version: "1", name, description, tools,
        // Bot 的人设和记忆由宿主从该联系人的目录注入。普通对话才直接用预设，避免盖过用户改过的人设。
        system: ({session}) => session?.owner?.plugin === "nbook.bots"
            ? "你是作者的常驻写作助手。请遵循当前联系人的人设，只使用它自己的记忆。跨作品查稿时使用 projects://<短名>/。"
            : Tag({name: "persona", children: persona}),
    });
    return {contributions: {[PROFILES_POINT]: {[id]: profile}}};
}
