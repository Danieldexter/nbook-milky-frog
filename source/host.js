import manifest from "../package.json" with {type: "json"};

const contribution = manifest.contributes.find((item) => item.id === "danieldexter.milky-frog/dynamicInteractions");
export const dynamicSetting = Object.freeze({key: contribution.id, declaration: contribution.declaration});
const levelContribution = manifest.contributes.find((item) => item.id === "danieldexter.milky-frog/interactionLevel");
export const levelSetting = Object.freeze({key: levelContribution.id, declaration: levelContribution.declaration});
const petContribution = manifest.contributes.find((item) => item.id === "danieldexter.milky-frog/deskPet");
export const petSetting = Object.freeze({key: petContribution.id, declaration: petContribution.declaration});
const sizeContribution = manifest.contributes.find((item) => item.id === "danieldexter.milky-frog/deskPetSize");
export const petSizeSetting = Object.freeze({key: sizeContribution.id, declaration: sizeContribution.declaration});
export const SKIN = "danieldexter.milky-frog.study";
export const frogPreset = manifest.contributes.find(item => item.capability === "bots.presets");

export function isActive(root) {
    const id = root.getAttribute("data-nb-skin");
    return id === SKIN || (id === null && root.hasAttribute("data-nb-skin-scene")
        && (root.getAttribute("style") ?? "").includes("/danieldexter.milky-frog/files/"));
}

/**
 * 0.19.2 的 nbook.projects/projects v5 只读方法。调用方只消费 stats.today，
 * 其余书架字段由拥有者校验并保留；不复制写方法，不从格式化的界面数字猜今日字数。
 */
export const shelfReadContract = Object.freeze({
    id: "nbook.projects/projects", version: 5, provider: "server", callers: ["browser", "tui"],
    methods: {
        shelf: {
            input: {type: "object", properties: {}, additionalProperties: false},
            output: {
                type: "array", items: {
                    type: "object", required: ["stats"], additionalProperties: true,
                    properties: {stats: {
                        type: "object", required: ["today"], additionalProperties: true,
                        properties: {today: {anyOf: [{type: "integer"}, {type: "null"}]}},
                    }},
                },
            },
            effect: "read",
            errors: {"registry-invalid": {type: "object", properties: {detail: {type: "string"}}, required: ["detail"], additionalProperties: false}},
        },
    },
    events: {},
});

/** 复用宿主的 null 语义：没有今天的快照表示未知，不能画成“今天 0 字”。 */
export function todayWords(items) {
    let total = null;
    for (const item of items) {
        const value = item?.stats?.today;
        if (Number.isSafeInteger(value)) total = (total ?? 0) + value;
    }
    return total;
}

/** 合并同一拍与在途刷新；退出书房/停用时由调用者取消，不做轮询。 */
export function createTodayReader(client, changed, signal) {
    let pending = false;
    let again = false;
    let queued = false;
    let wanted = false;
    let generation = 0;
    return {
        request() {
            wanted = true;
            if (queued || signal.aborted) return;
            if (pending) { again = true; return; }
            queued = true;
            queueMicrotask(async () => {
                queued = false;
                if (!wanted || signal.aborted) return;
                pending = true;
                const current = generation;
                try {
                    const result = await client.shelf({}, {signal});
                    if (!signal.aborted && wanted && current === generation) changed(result.ok ? todayWords(result.value) : null);
                } finally {
                    pending = false;
                    if (again && wanted && !signal.aborted) { again = false; this.request(); }
                }
            });
        },
        pause() { wanted = false; again = false; generation++; },
    };
}
