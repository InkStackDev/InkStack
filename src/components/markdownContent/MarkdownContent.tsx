import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "./MarkdownContent.module.css";

interface MarkdownContentProps {
    content: string;
    className?: string;
}

const markdownComponents: Components = {
    a: ({ href, children, title }) => {
        const isExternal = typeof href === "string" && /^https?:\/\//i.test(href);
        return (
            <a
                href={href}
                title={title}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer nofollow" : undefined}
            >
                {children}
            </a>
        );
    },
};

/** 通用 Markdown 渲染：支持 GFM、代码块、表格、任务列表及普通段落换行。 */
const MarkdownContent = ({ content, className }: MarkdownContentProps) => {
    const classes = [styles.content, className].filter(Boolean).join(" ");

    return (
        <div className={classes}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                {content}
            </ReactMarkdown>
        </div>
    );
};

export default MarkdownContent;
