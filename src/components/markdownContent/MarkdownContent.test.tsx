import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MarkdownContent from "./MarkdownContent";

describe("MarkdownContent", () => {
    it("renders GFM content, external links, and raw HTML as text", () => {
        const html = renderToStaticMarkup(
            <MarkdownContent
                content={[
                    "# 标题",
                    "",
                    "**粗体** 和 [外部链接](https://example.com)",
                    "",
                    "| 列 A | 列 B |",
                    "| ---- | ---- |",
                    "| 1 | 2 |",
                    "",
                    "```ts",
                    "const value = 1;",
                    "```",
                    "",
                    "<script>alert('xss')</script>",
                ].join("\n")}
            />,
        );

        expect(html).toContain("<h1>标题</h1>");
        expect(html).toContain("<strong>粗体</strong>");
        expect(html).toContain('href="https://example.com"');
        expect(html).toContain('target="_blank"');
        expect(html).toContain("<table>");
        expect(html).toContain("<pre>");
        expect(html).toContain("&lt;script&gt;");
        expect(html).not.toContain("<script>");
    });
});
