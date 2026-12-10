export const TIMING = Object.freeze({look: 90, idle: 60_000, nudge: 180_000, bubble: 3_000, nudgeBubble: 4_000,
    rise: 1_800, settle: 220, squish: 360, blinkDown: 80, blinkUp: 130});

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
