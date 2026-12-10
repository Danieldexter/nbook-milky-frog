import {describe, expect, test} from "bun:test";
import {inlineLinkParts, inlineLinksToText} from "./inline-links.js";

describe("书房摘录的链接显示", () => {
    test("链接文字成为标签，路径不进入显示文字", () => {
        const excerpt = "[世界观设定](project://book/设定.md) 故事从港湾开始。";
        expect(inlineLinkParts(excerpt)).toEqual([
            {text: "世界观设定", link: true},
            {text: " 故事从港湾开始。", link: false},
        ]);
        expect(inlineLinksToText(excerpt)).toBe("世界观设定 故事从港湾开始。");
    });

    test("多个链接与中文正文保持顺序", () => {
        expect(inlineLinksToText("从[港湾](a.md)到[灯塔](b.md)，清晨。"))
            .toBe("从港湾到灯塔，清晨。");
    });

    test("地址中的括号和带引号的标题不截断正文", () => {
        expect(inlineLinksToText('[港湾](资料/港湾(旧).md "沿岸 ) 城镇")起雾了。'))
            .toBe("港湾起雾了。");
        expect(inlineLinksToText("[港湾](<资料/港湾).md>)起雾了。"))
            .toBe("港湾起雾了。");
    });

    test("截断的链接和转义后的方括号按摘录原样显示", () => {
        for (const excerpt of ["[还没写完](资料/", "[未闭合", "\\[不是链接](a.md)", "普通正文"]) {
            expect(inlineLinksToText(excerpt)).toBe(excerpt);
        }
    });

    test("图片语法保持原样，链接标签内的转义恢复为文字", () => {
        expect(inlineLinksToText("![港湾](cover.png)")).toBe("![港湾](cover.png)");
        expect(inlineLinksToText("[港湾\\[旧\\]](a.md)")).toBe("港湾[旧]");
    });

    test("HTML 样式的标签仍作为纯文字返回", () => {
        expect(inlineLinkParts('[<img src=x onerror=alert(1)>](a.md)'))
            .toEqual([{text: "<img src=x onerror=alert(1)>", link: true}]);
    });
});
