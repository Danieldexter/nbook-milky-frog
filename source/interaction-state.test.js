import {describe, expect, test} from "bun:test";
import {createTodayReader, todayWords} from "./host.js";
import {blinkScale, ClickBurst, dailyMood, daydream, deskHit, eyeTarget, frogWords, IdleClock, interactionLevel, laughPose, LEVELS, localPoint, Milestones, mixLook, nightAt, PHRASES, phrase, pupilLook, thinkingLook} from "./interaction-state.js";

describe("奶蛙的眼睛与今日状态", () => {
    test("任意方向按欧氏距离限制眼球，中心不产生 NaN", () => {
        expect(eyeTarget(0, 0)).toEqual({x: 0, y: 0});
        for (let angle = 0; angle < 360; angle += 7) {
            const rad = angle / 180 * Math.PI;
            const look = eyeTarget(Math.cos(rad) * 10_000, Math.sin(rad) * 10_000);
            expect(Math.hypot(look.x, look.y)).toBeCloseTo(2.5, 10);
            expect(look.x * Math.cos(rad) + look.y * Math.sin(rad)).toBeGreaterThan(0);
        }
    });
    test("跟随在 90ms 内线性到达，持续改目标时可从当前插值折返", () => {
        const start = {x: 0, y: 0}, right = {x: 2.5, y: 0};
        expect(mixLook(start, right, 45)).toEqual({x: 1.25, y: 0});
        expect(mixLook(start, right, 90)).toEqual(right);
        expect(mixLook(start, right, 500)).toEqual(right);
        expect(mixLook(mixLook(start, right, 45), {x: -2.5, y: 0}, 45)).toEqual({x: -.625, y: 0});
    });
    test("未知今日字数不冒充零，净增达到 2000 才微笑", () => {
        const day = new Date(2026, 11, 10, 12);
        expect(dailyMood(null, day)).toEqual({zero: false, smile: false, night: false});
        expect(dailyMood(0, day).zero).toBe(true);
        expect(dailyMood(1999, day).smile).toBe(false);
        expect(dailyMood(2000, day).smile).toBe(true);
        expect(dailyMood(-20, day).zero).toBe(false);
    });
    test("本地深夜边界为 02:00 含、05:00 不含", () => {
        expect(nightAt(new Date(2026, 11, 10, 1, 59, 59))).toBe(false);
        expect(nightAt(new Date(2026, 11, 10, 2))).toBe(true);
        expect(nightAt(new Date(2026, 11, 10, 4, 59, 59))).toBe(true);
        expect(nightAt(new Date(2026, 11, 10, 5))).toBe(false);
    });
    test("读原始 stats.today，不把总字数、万字或未知快照当今天输入", () => {
        expect(todayWords([{stats: {words: 999_999, today: null}}])).toBeNull();
        expect(todayWords([{stats: {words: 99_999, today: 0}}])).toBe(0);
        expect(todayWords([{stats: {today: 1999}}, {stats: {today: 2}}, {stats: {today: null}}])).toBe(2001);
    });
    test("文案按真实零字、深夜和停笔场景选择", () => {
        const day = new Date(2026, 11, 10, 12), night = new Date(2026, 11, 10, 2);
        expect(PHRASES.zero).toContain(phrase("click", 0, day, () => .5));
        expect(PHRASES.general).toContain(phrase("click", null, day, () => .5));
        expect(PHRASES.night).toContain(phrase("click", 4000, night, () => .5));
        expect(PHRASES.idle).toContain(phrase("idle", 0, night, () => .5));
    });
    test("眨眼闭合和张开都可观察到，完成后回到睁眼", () => {
        expect(blinkScale(0)).toBe(1);
        expect(blinkScale(40)).toBe(.5);
        expect(blinkScale(80)).toBe(.02);
        expect(blinkScale(145)).toBe(.5);
        expect(blinkScale(210)).toBe(1);
    });
    test("思考的双瞳共用左、右、上与转圈方向", () => {
        expect(thinkingLook(0)).toEqual({x: -2, y: 0});
        expect(thinkingLook(900)).toEqual({x: 2, y: 0});
        expect(thinkingLook(1800)).toEqual({x: 0, y: -2});
        expect(Math.hypot(...Object.values(thinkingLook(3000)))).toBeCloseTo(2);
    });
});

describe("v1.3.0 档位与桌前节拍", () => {
    test("quiet 保留基础角色但关扩展，playful 默认，chaotic 才开放二段和破防彩蛋", () => {
        expect(interactionLevel(undefined)).toBe("playful");
        expect(interactionLevel("quiet")).toBe("quiet");
        expect(Object.values(LEVELS.quiet).every((value) => value === false)).toBe(true);
        expect(LEVELS.playful).toMatchObject({welcome: true, lamp: true, bubbles: true, milestones: true, cross: false, melt: false, secondLaugh: false});
        expect(Object.values(LEVELS.chaotic).every(Boolean)).toBe(true);
    });
    test("准确重复 1/2/1/2/1/2/1，二段在2500ms开始且每帧时长缩短25%", () => {
        const starts = [0, 110, 240, 340, 475, 575, 730, 970];
        expect(starts.map((time) => laughPose(time, "playful").frame)).toEqual([1, 2, 1, 2, 1, 2, 1, 1]);
        expect(starts.slice(0, 7).map((time) => laughPose(time, "playful").next)).toEqual([110, 130, 100, 135, 100, 155, 240]);
        expect(laughPose(2499, "chaotic")).toMatchObject({second: false, next: 1});
        expect(laughPose(2500, "chaotic")).toMatchObject({frame: 1, second: true, next: 82.5});
        expect(laughPose(2582.5, "chaotic")).toMatchObject({frame: 2, second: true, next: 97.5});
        expect(laughPose(5000, "playful").second).toBe(false);
        expect(laughPose(99999, "chaotic", true)).toEqual({frame: 2, second: false, next: null, beat: 0});
    });
    test("奶蛙和灯绳以真实图框换算，互斥且图框外、零尺寸均不命中", () => {
        const bounds = {left: 100, top: 200, width: 372.5, height: 260.5};
        expect(deskHit(bounds, 100 + 745 * .7 / 2, 200 + 521 * .4 / 2)).toBe("frog");
        expect(deskHit(bounds, 100 + 253 / 2, 200 + 260 / 2)).toBe("lamp");
        expect(deskHit(bounds, 99, 300)).toBeNull();
        expect(deskHit(bounds, 300, 465)).toBeNull();
        expect(deskHit({...bounds, width: 0}, 200, 300)).toBeNull();
    });
    test("同角色3秒滑动窗口第五次融化，2800ms后回弹，恢复前点击不续命", () => {
        const burst = new ClickBurst();
        for (const now of [0, 500, 1000, 1500]) expect(burst.tap(now)).toEqual({phase: "rest", triggered: false});
        expect(burst.tap(2000)).toEqual({phase: "melted", triggered: true});
        expect(burst.tap(4000)).toEqual({phase: "melted", triggered: false});
        expect(burst.phase(4799)).toBe("melted");
        expect(burst.phase(4800)).toBe("recover");
        expect(burst.phase(5160)).toBe("rest");
        burst.reset();
        for (const now of [0, 751, 1502, 2253, 3004]) expect(burst.tap(now).triggered).toBe(false);
        expect(burst.tap(3500).triggered).toBe(true);
    });
    test("只有chaotic鼻梁热区让左右瞳孔向内收敛，移开后回到正常欧氏半径", () => {
        for (const [kind, x, y] of [["book", 128, 70], ["peeker", 110, 48]]) {
            const look = pupilLook(kind, x, y, "chaotic");
            expect(look.x + look.cross).toBe(3.5);
            expect(look.x - look.cross).toBe(-3.5);
            expect(pupilLook(kind, x, y, "playful").cross).toBe(0);
            const away = pupilLook(kind, x + 1000, y + 500, "chaotic");
            expect(away.cross).toBe(0);
            expect(Math.hypot(away.x, away.y)).toBeLessThanOrEqual(2.5);
        }
    });
    test("书房60秒、探头180秒才偶发放空，缓慢上漂后回到普通眼神", () => {
        expect(daydream(59_999, "book").active).toBe(false);
        expect(daydream(60_000, "book").active).toBe(true);
        expect(daydream(61_700, "book").y).toBe(-2.5);
        expect(daydream(63_400, "book").active).toBe(false);
        expect(daydream(179_999, "peeker").active).toBe(false);
        expect(daydream(180_000, "peeker").active).toBe(true);
    });
    test("休息与抬头相位按实际头部矩阵命中鼻梁，不使用整个SVG未偏移的中心", () => {
        for (const offset of [96 * .38, 96 * .04]) {
            const matrix = {a: .5, b: 0, c: 0, d: .5, e: 200, f: 500 + offset * .5};
            const point = localPoint(matrix, 200 + 110 * .5, matrix.f + 48 * .5);
            expect(point.x).toBeCloseTo(110, 10);
            expect(point.y).toBeCloseTo(48, 10);
            expect(pupilLook("peeker", point.x, point.y, "chaotic").cross).toBe(3.5);
        }
        expect(localPoint({a: 0, b: 0, c: 0, d: 0, e: 0, f: 0}, 10, 10)).toBeNull();
    });
    test("首个有效today为会话基线，一次跨多档只交最高档，下降与热重装不重复", () => {
        const milestones = new Milestones();
        expect(milestones.observe(null)).toBeNull();
        expect(milestones.observe(8000)).toBeNull();
        expect(milestones.observe(8100)).toBe(100);
        expect(milestones.observe(10001)).toBe(2000);
        expect([...milestones.seen]).toEqual([100, 500, 1000, 2000]);
        expect(milestones.observe(8500)).toBeNull();
        const nextDynamicLayer = milestones;
        expect(nextDynamicLayer.observe(10100)).toBeNull();
        expect(frogWords("milestone", {amount: 500, english: true})).toContain("+500 words");
        expect(frogWords("melt", {random: () => 0})).toBe("被你戳扁了，满意了吗");
    });
});

describe("当前章节的前台停笔计时", () => {
    test("60秒升起，180秒到提示边界，输入立即归零", () => {
        const idle = new IdleClock(); idle.resume(100);
        expect(idle.phase(60_099)).toBe("rest");
        expect(idle.phase(60_100)).toBe("raised");
        expect(idle.next(60_100)).toBe(120_000);
        expect(idle.next(180_100)).toBeNull();
        idle.reset(180_100);
        expect(idle.phase(180_100)).toBe("rest");
        expect(idle.value(180_100)).toBe(0);
    });
    test("后台的120秒不计入停笔，回来继续剩余10秒", () => {
        const idle = new IdleClock(); idle.resume(0); idle.pause(50_000);
        expect(idle.value(170_000)).toBe(50_000);
        idle.resume(170_000);
        expect(idle.phase(179_999)).toBe("rest");
        expect(idle.phase(180_000)).toBe("raised");
    });
    test("暂停时切章节重置，恢复不会继承上篇的酝酿时间", () => {
        const idle = new IdleClock(); idle.resume(0); idle.pause(70_000); idle.reset(80_000);
        idle.resume(90_000);
        expect(idle.value(100_000)).toBe(10_000);
        expect(idle.phase(100_000)).toBe("rest");
    });
});

describe("今日字数读取的合并与撤回", () => {
    test("同一拍合并，在途更新只补一次，后台和停止后不再请求", async () => {
        const signal = new AbortController();
        const pending = [], seen = [];
        let calls = 0;
        const reader = createTodayReader({shelf() { calls++; return new Promise((resolve) => pending.push(resolve)); }}, (value) => seen.push(value), signal.signal);
        reader.request(); reader.request(); await Promise.resolve();
        expect(calls).toBe(1);
        reader.request(); reader.request();
        pending.shift()({ok: true, value: [{stats: {today: 0}}]});
        await Promise.resolve(); await Promise.resolve();
        expect(calls).toBe(2); expect(seen).toEqual([0]);
        reader.pause();
        pending.shift()({ok: true, value: [{stats: {today: 3000}}]});
        await Promise.resolve(); await Promise.resolve();
        expect(calls).toBe(2); expect(seen).toEqual([0]);
        signal.abort(); reader.request(); await Promise.resolve();
        expect(calls).toBe(2);
    });
});
