import {commandServiceKey} from "@notnotype/nb-plugin-sdk/commands";

// Bot v6 没有 SDK 子路径。只声明要用的三个方法和一个事件，不保留列表里的对话摘要。
const text = {type: "string"};
const record = (properties, additionalProperties = false) => ({type: "object", properties, required: Object.keys(properties), additionalProperties});
const empty = record({});
const detail = record({detail: text});
const contacts = {type: "array", items: record({id: text, name: text, profile: text}, true)};
export const botsContract = {
    id: "nbook.bots/bots", version: 6, provider: "server", callers: ["browser"],
    methods: {
        list: {input: empty, output: contacts, effect: "read"},
        create: {
            input: record({preset: text, name: {...text, maxLength: 1000}}), output: record({botId: text}), effect: "write",
            errors: {"unknown-preset": empty, "invalid-name": record({problem: text, detail: text}), "storage-failed": detail, "create-failed": detail},
        },
        ensureMain: {
            input: record({botId: text}), output: record({sessionId: text}), effect: "write",
            errors: {
                "unknown-bot": empty, "owner-mismatch": empty, "bot-unavailable": record({code: text, profile: text}, true),
                ...Object.fromEntries(["session-busy", "log-corrupt", "log-broken", "needs-migration", "storage-failed", "session-not-found",
                    "session-exists", "invalid-session-id", "session-incomplete", "unknown-profile", "open-failed", "profile-invalid",
                    "invalid-initial", "invalid-owner", "extension-missing", "dependency-missing", "dependency-cycle"].map(code => [code, record({}, true)])),
            },
        },
    },
    events: {botsChanged: {filter: empty, payload: contacts}},
};

/** 一个预设对应一个独立岗位。列表按创建顺序返回；用户改名、置顶都不会改变绑定。 */
export function bindBot(context, preset, changed, locks) {
    const {name, profile} = preset.declaration;
    const bots = context.remote.use(botsContract);
    let subscription = null, stopped = false, busy = false, generation = 0;
    let state = {kind: "loading", bot: null};
    function publish(kind, bot = null) {
        if (stopped || (state.kind === kind && state.bot?.id === bot?.id && state.bot?.name === bot?.name)) return;
        state = {kind, bot};
        changed(state);
    }
    function receive(items) {
        generation++;
        const match = items.find(item => item.profile === profile);
        // 服务刚启动、还没读完记录时列表也会是空的，不能据此创建第二只。
        if (items.length === 0) publish("offline");
        else publish("ready", match ? {id: match.id, name: match.name} : null);
    }
    async function refresh() {
        const request = ++generation;
        const listed = await bots.list({});
        if (stopped || request !== generation) return;
        if (listed.ok) receive(listed.value);
        else publish("offline");
    }
    async function connect() {
        const info = await context.remote.lookup(botsContract);
        if (stopped) return;
        if (!info.ok) return publish("offline");
        if (info.value.status !== "provided") return publish("unsupported");
        const result = await bots.events.botsChanged.subscribe({}, receive, {
            onResync: refresh,
            onEnd() { subscription = null; generation++; publish("offline"); },
        });
        if (!result.ok) return publish("offline");
        if (stopped) return result.value.release();
        subscription = result.value;
        await refresh();
    }
    async function adopt() {
        if (stopped) return;
        await refresh();
        if (stopped || state.kind !== "ready") return "offline";
        if (state.bot) return "adopted";
        const created = await bots.create({preset: preset.id, name});
        if (!created.ok) {
            if (created.code === "unknown-preset") return "missing";
            // 写入丢回执时服务端可能已经建好，绝不自动重发。
            return created.code === "unknown-outcome" || created.code === "storage-failed" ? "uncertain" : "failed";
        }
        publish("ready", {id: created.value.botId, name});
        return "adopted";
    }
    async function chat(id) {
        const commands = await context.services.resolve(commandServiceKey);
        if (stopped || commands.status !== "resolved" || state.bot?.id !== id) return "openFailed";
        const main = await bots.ensureMain({botId: id});
        if (stopped || !main.ok || state.bot?.id !== id) return "openFailed";
        const opened = await commands.instance.execute("nbook.agent.focus-session", {sessionId: main.value.sessionId}, {source: "user"});
        return opened.ok ? null : "openFailed";
    }
    void connect();
    return {
        async run() {
            if (busy || stopped || state.kind === "loading") return;
            if (state.kind === "unsupported") return "unsupported";
            busy = true;
            try {
                if (state.kind === "offline") {
                    await (subscription ? refresh() : connect());
                    return state.kind === "ready" ? null : state.kind;
                }
                if (state.bot) return await chat(state.bot.id);
                // 多个作品窗口共用一个状态根。把「复查、创建」放在同一把同源锁里。
                return await (locks ? locks.request(`desk-pet:${preset.id}`, adopt) : adopt());
            } finally {
                busy = false;
            }
        },
        stop() { stopped = true; subscription?.release(); },
    };
}
