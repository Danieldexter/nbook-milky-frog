export const TIMING = Object.freeze({look: 90, idle: 60_000, nudge: 180_000, bubble: 3_000, nudgeBubble: 4_000,
    rise: 1_800, settle: 220, squish: 360, blinkDown: 80, blinkUp: 130,
    burst: 3_000, melt: 2_800, recover: 360, laughSecond: 2_500, touchLaugh: 2_000, sticker: 1_100,
    dreamQuiet: 4_000, dreamPeriod: 22_000, dreamDuration: 3_400, typing: 800});

export const LEVELS = Object.freeze({
    quiet: Object.freeze({welcome: false, lamp: false, bubbles: false, squish: false, logo: false, milestones: false, cross: false, melt: false, secondLaugh: false, nightEyes: false}),
    playful: Object.freeze({welcome: true, lamp: true, bubbles: true, squish: true, logo: true, milestones: true, cross: false, melt: false, secondLaugh: false, nightEyes: false}),
    chaotic: Object.freeze({welcome: true, lamp: true, bubbles: true, squish: true, logo: true, milestones: true, cross: true, melt: true, secondLaugh: true, nightEyes: true}),
});
export function interactionLevel(value) { return Object.hasOwn(LEVELS, value) ? value : "playful"; }

/** 画框使用素材原生坐标；热区、灯绳与眼圈均跟随同一个 745×521 测量盒。 */
export const DESK = Object.freeze({width: 745, height: 521,
    cord: {x: 253, y: 213, length: 59},
    eyes: [{left: [466, 74], right: [569, 73]}, {left: [492, 57], right: [589, 60]}, {left: [483, 65], right: [582, 75]}],
});
export function deskHit(bounds, clientX, clientY) {
    if (bounds.width <= 0 || bounds.height <= 0) return null;
    const x = (clientX - bounds.left) / bounds.width, y = (clientY - bounds.top) / bounds.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    if (x >= .08 && x <= .405 && y >= .19 && y <= .79) return "lamp";
    if (x >= .45 && x <= .98 && y >= .02 && y <= .85) return "frog";
    return null;
}

export const LAUGH_BEATS = Object.freeze([110, 130, 100, 135, 100, 155, 240]);
export const LAUGH_FRAMES = Object.freeze([1, 2, 1, 2, 1, 2, 1]);
export const LAUGH_CYCLE = LAUGH_BEATS.reduce((a, b) => a + b, 0);
export const CORD_PULL = Object.freeze([
    {transform: "translateY(0)"}, {transform: "translateY(8px)", offset: .3},
    {transform: "translateY(-2px)", offset: .7}, {transform: "translateY(0)"},
]);
export function laughPose(elapsed, level = "playful", reduced = false) {
    if (reduced) return {frame: 2, second: false, next: null, beat: 0};
    const second = LEVELS[interactionLevel(level)].secondLaugh && elapsed >= TIMING.laughSecond;
    const speed = second ? 4 / 3 : 1;
    const time = second ? (elapsed - TIMING.laughSecond) * speed : Math.max(0, elapsed);
    let position = time % LAUGH_CYCLE;
    for (let beat = 0; beat < LAUGH_BEATS.length; beat++) {
        if (position < LAUGH_BEATS[beat]) {
            let next = (LAUGH_BEATS[beat] - position) / speed;
            if (!second && LEVELS[interactionLevel(level)].secondLaugh) next = Math.min(next, TIMING.laughSecond - elapsed);
            return {frame: LAUGH_FRAMES[beat], second, next: Math.max(1, next), beat};
        }
        position -= LAUGH_BEATS[beat];
    }
}

export function laughSticker(index, english) {
    const words = english ? ["ha", "haha", "ribbit haha", "pfft"] : ["哈", "哈哈", "哈哈哈", "呱哈哈", "噗"];
    return {text: words[index % words.length], left: 72 + index % 3 * 7, top: 18 - index % 3 * 4, rotate: index % 2 ? 9 : -9};
}
export const STICKER_FLOAT = Object.freeze([
    {opacity: 0, transform: "translate(0, 4px) scale(.8)", offset: 0},
    {opacity: 1, transform: "translate(4px, -8px) scale(1)", offset: .18},
    {opacity: 1, transform: "translate(15px, -26px) scale(1)", offset: .75},
    {opacity: 0, transform: "translate(24px, -40px) scale(.96)", offset: 1},
]);

/** 每个角色各持有一份；融化和回弹期间的点按不续命、不产生第二套动画。 */
export class ClickBurst {
    clicks = [];
    meltedAt = null;
    reset() { this.clicks = []; this.meltedAt = null; }
    phase(now) {
        if (this.meltedAt === null) return "rest";
        const elapsed = now - this.meltedAt;
        return elapsed < TIMING.melt ? "melted" : elapsed < TIMING.melt + TIMING.recover ? "recover" : "rest";
    }
    tap(now) {
        if (this.phase(now) !== "rest") return {phase: this.phase(now), triggered: false};
        this.clicks = this.clicks.filter((time) => now - time <= TIMING.burst);
        this.clicks.push(now);
        if (this.clicks.length < 5) return {phase: "rest", triggered: false};
        this.clicks = []; this.meltedAt = now;
        return {phase: "melted", triggered: true};
    }
}

export const MELT = Object.freeze([
    {offset: 0, transform: "scale(1, 1)"},
    {offset: .08, transform: "scale(1.36, .52)"},
    {offset: TIMING.melt / (TIMING.melt + TIMING.recover), transform: "scale(1.36, .52)"},
    {offset: .94, transform: "scale(.92, 1.12)"},
    {offset: 1, transform: "scale(1, 1)"},
]);

/** x/y 是 SVG 坐标，返回组位移与两颗瞳孔相反的独立位移。 */
export function pupilLook(kind, x, y, level) {
    const middle = kind === "book" ? {x: 128, y: 70} : {x: 110, y: 48};
    const dx = x - middle.x, dy = y - middle.y;
    const cross = LEVELS[interactionLevel(level)].cross && Math.abs(dx) <= 12 && Math.abs(dy) <= 14;
    return {...(cross ? {x: 0, y: 0} : eyeTarget(dx, dy)), cross: cross ? 3.5 : 0};
}

/** getScreenCTM 包含探头的 CSS translate 与 SVG 缩放；用实际矩阵换回头部坐标。 */
export function localPoint(matrix, x, y) {
    const determinant = matrix.a * matrix.d - matrix.b * matrix.c;
    if (determinant === 0) return null;
    const dx = x - matrix.e, dy = y - matrix.f;
    return {x: (matrix.d * dx - matrix.c * dy) / determinant, y: (matrix.a * dy - matrix.b * dx) / determinant};
}

export function daydream(elapsed, kind, inactive = Infinity) {
    if (kind === "peeker" && inactive < TIMING.dreamQuiet) return {active: false, y: 0, next: TIMING.dreamQuiet - inactive};
    const threshold = kind === "book" ? TIMING.idle : TIMING.nudge;
    if (elapsed < threshold) return {active: false, y: 0, next: threshold - elapsed};
    const phase = (elapsed - threshold) % TIMING.dreamPeriod;
    return phase < TIMING.dreamDuration
        ? {active: true, y: -2.5 * Math.sin(phase / TIMING.dreamDuration * Math.PI), next: TIMING.dreamDuration - phase}
        : {active: false, y: 0, next: TIMING.dreamPeriod - phase};
}

/** 活在窗口激活作用域中，动态层重装也不重设基线；一次跨多档只交最高一档。 */
export class Milestones {
    baseline = null;
    seen = new Set();
    observe(today) {
        if (!Number.isSafeInteger(today)) return null;
        if (this.baseline === null) { this.baseline = today; return null; }
        const crossed = [100, 500, 1_000, 2_000].filter((step) => today - this.baseline >= step && !this.seen.has(step));
        for (const step of crossed) this.seen.add(step);
        return crossed.at(-1) ?? null;
    }
}

export function frogWords(kind, {today = null, date = new Date(), level = "playful", english = false, amount, random = Math.random} = {}) {
    if (kind === "milestone") return english ? `Today +${amount} words. Frog noted it.` : `今日 +${amount} 字，蛙蛙记账了`;
    if (kind === "lamp") return english ? "Lights out. I still see you procrastinating." : "关灯了我也看得见你没写字";
    const pools = {
        melt: english ? ["Flattened. Happy now?", "Reinflating…", "One more poke and I become egg custard."] : ["被你戳扁了，满意了吗", "已摊平，正在重新充气…", "再戳就变成蛋黄派了"],
        chaotic: english ? ["No thoughts. Just frog.", "My draft is also blank.", "Ribbit. That counts as a word."] : ["脑子空空，蛙蛙抽风", "我的草稿也是空的", "呱，这也算一个字吧"],
        normal: english ? ["Poke me, then write the next line.", "Squishy. Still not writing for you.", "Cheering you on with blank eyes."] : null,
    };
    const pool = kind === "melt" ? pools.melt : level === "chaotic" && kind !== "idle" ? pools.chaotic : english ? pools.normal : null;
    return pool === null ? phrase(kind, today, date, random) : pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

export const PHRASES = Object.freeze({
    general: ["别点我，去写下一句", "已帮你把焦虑存进草稿箱", "Q 弹，但不会替你码字", "你刚才是不是想摸鱼", "正在用死鱼眼为你加油"],
    zero: ["今日键盘磨损度：0%", "新建章节按钮不会自己按下去", "空白文档也是某种极简艺术"],
    idle: ["光标闪得挺有节奏的", "这一句已经酝酿很久了", "实在卡住就先写个占位符吧"],
    night: ["凌晨两点，建议保存后睡觉", "黑眼圈已经替你画好了"],
});

export const SQUISH = Object.freeze([
    {offset: 0, transform: "scale(1, 1)"},
    {offset: .25, transform: "scale(1.16, .78)"},
    {offset: .55, transform: "scale(.94, 1.08)"},
    {offset: .8, transform: "scale(1.03, .97)"},
    {offset: 1, transform: "scale(1, 1)"},
]);

export function nightAt(date) { const hour = date.getHours(); return hour >= 2 && hour < 5; }
export function dailyMood(today, date) {
    return {zero: today === 0, smile: today !== null && today >= 2_000, night: nightAt(date)};
}
export function phrase(kind, today, date, random = Math.random) {
    const pool = PHRASES[kind === "idle" ? "idle" : nightAt(date) ? "night" : today === 0 ? "zero" : "general"];
    return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
}

/** 按方向限制欧氏半径，不分别夹紧 x/y；对角线也不会超过 2.5。 */
export function eyeTarget(dx, dy, radius = 2.5) {
    const length = Math.hypot(dx, dy);
    if (length === 0) return {x: 0, y: 0};
    const distance = Math.min(radius, length / 80);
    return {x: dx / length * distance, y: dy / length * distance};
}
export function mixLook(from, to, elapsed) {
    const progress = Math.max(0, Math.min(1, elapsed / TIMING.look));
    return {x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress};
}

/** 仅累计前台时间，切后台保留已等的时长；切文档或任意输入重新开始。 */
export class IdleClock {
    elapsed = 0;
    started = null;
    value(now) { return this.elapsed + (this.started === null ? 0 : Math.max(0, now - this.started)); }
    resume(now) { if (this.started === null) this.started = now; }
    pause(now) { this.elapsed = this.value(now); this.started = null; }
    reset(now) { this.elapsed = 0; if (this.started !== null) this.started = now; }
    phase(now) { return this.value(now) >= TIMING.idle ? "raised" : "rest"; }
    next(now) { const value = this.value(now); return value < TIMING.idle ? TIMING.idle - value : value < TIMING.nudge ? TIMING.nudge - value : null; }
}

export function thinkingLook(elapsed) {
    const step = Math.floor(elapsed / 900) % 4;
    if (step === 0) return {x: -2, y: 0};
    if (step === 1) return {x: 2, y: 0};
    if (step === 2) return {x: 0, y: -2};
    const angle = (elapsed % 900) / 900 * Math.PI * 2;
    return {x: Math.cos(angle) * 2, y: Math.sin(angle) * 2};
}

/** 官方初次 2.5–4.5 秒，后续 3.2–5.6 秒；眼皮闭合/张开沿用官方 80/130ms。 */
export function nextBlink(first, random = Math.random) { return first ? 2_500 + random() * 2_000 : 3_200 + random() * 2_400; }
export function blinkScale(elapsed) {
    if (elapsed < TIMING.blinkDown) return Math.max(.02, 1 - elapsed / TIMING.blinkDown);
    if (elapsed < TIMING.blinkDown + TIMING.blinkUp) return Math.max(.02, (elapsed - TIMING.blinkDown) / TIMING.blinkUp);
    return 1;
}
