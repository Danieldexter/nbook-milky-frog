import {describe, expect, test} from "bun:test";
import {createTodayReader, todayWords} from "./host.js";
import {blinkScale, dailyMood, eyeTarget, IdleClock, mixLook, nightAt, PHRASES, phrase, thinkingLook} from "./interaction-state.js";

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
