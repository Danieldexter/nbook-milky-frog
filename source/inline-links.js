/** 只消去完整的 Markdown 行内链接地址；残缺摘录与其它 Markdown 原样保留。 */
export function inlineLinkParts(input) {
    const parts = [];
    let plain = "";
    let cursor = 0;
    while (cursor < input.length) {
        if (input[cursor] === "\\") { plain += input.slice(cursor, cursor + 2); cursor += 2; continue; }
        if (input[cursor] !== "[" || input[cursor - 1] === "!") { plain += input[cursor++]; continue; }
        let labelEnd = cursor + 1;
        let brackets = 1;
        for (; labelEnd < input.length && brackets > 0; labelEnd++) {
            if (input[labelEnd] === "\\") labelEnd++;
            else if (input[labelEnd] === "[") brackets++;
            else if (input[labelEnd] === "]") brackets--;
        }
        if (brackets !== 0 || input[labelEnd] !== "(") { plain += input[cursor++]; continue; }
        let end = labelEnd + 1;
        let parentheses = 1;
        let quote = "";
        let angle = false;
        for (; end < input.length && parentheses > 0; end++) {
            const char = input[end];
            if (char === "\\") end++;
            else if (quote !== "") { if (char === quote) quote = ""; }
            else if (angle) { if (char === ">") angle = false; }
            else if (char === "<" && end === labelEnd + 1) angle = true;
            else if ((char === '"' || char === "'") && /\s/u.test(input[end - 1])) quote = char;
            else if (char === "(") parentheses++;
            else if (char === ")") parentheses--;
        }
        if (parentheses !== 0) { plain += input[cursor++]; continue; }
        if (plain !== "") parts.push({text: plain, link: false});
        plain = "";
        parts.push({text: input.slice(cursor + 1, labelEnd - 1).replace(/\\([\[\]()\\])/gu, "$1"), link: true});
        cursor = end;
    }
    if (plain !== "") parts.push({text: plain, link: false});
    return parts;
}
export function inlineLinksToText(input) { return inlineLinkParts(input).map((part) => part.text).join(""); }
