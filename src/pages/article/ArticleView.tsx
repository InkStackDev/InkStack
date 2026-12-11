import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ReactMarkdown from "react-markdown";
import {
    articleMarkdownComponents,
    baseArticleMarkdownPlugins,
    type ArticleMarkdownPluginProps,
} from "@/components/articleView/Markdown";
import SyntaxHighlighter from "react-syntax-highlighter/dist/esm/prism-light";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import bash from "react-syntax-highlighter/dist/esm/languages/prism/bash";
import c from "react-syntax-highlighter/dist/esm/languages/prism/c";
import cpp from "react-syntax-highlighter/dist/esm/languages/prism/cpp";
import csharp from "react-syntax-highlighter/dist/esm/languages/prism/csharp";
import css from "react-syntax-highlighter/dist/esm/languages/prism/css";
import diff from "react-syntax-highlighter/dist/esm/languages/prism/diff";
import docker from "react-syntax-highlighter/dist/esm/languages/prism/docker";
import go from "react-syntax-highlighter/dist/esm/languages/prism/go";
import graphql from "react-syntax-highlighter/dist/esm/languages/prism/graphql";
import java from "react-syntax-highlighter/dist/esm/languages/prism/java";
import javascript from "react-syntax-highlighter/dist/esm/languages/prism/javascript";
import json from "react-syntax-highlighter/dist/esm/languages/prism/json";
import jsx from "react-syntax-highlighter/dist/esm/languages/prism/jsx";
import kotlin from "react-syntax-highlighter/dist/esm/languages/prism/kotlin";
import markdown from "react-syntax-highlighter/dist/esm/languages/prism/markdown";
import php from "react-syntax-highlighter/dist/esm/languages/prism/php";
import python from "react-syntax-highlighter/dist/esm/languages/prism/python";
import ruby from "react-syntax-highlighter/dist/esm/languages/prism/ruby";
import rust from "react-syntax-highlighter/dist/esm/languages/prism/rust";
import scss from "react-syntax-highlighter/dist/esm/languages/prism/scss";
import sql from "react-syntax-highlighter/dist/esm/languages/prism/sql";
import swift from "react-syntax-highlighter/dist/esm/languages/prism/swift";
import tsx from "react-syntax-highlighter/dist/esm/languages/prism/tsx";
import typescript from "react-syntax-highlighter/dist/esm/languages/prism/typescript";
import yaml from "react-syntax-highlighter/dist/esm/languages/prism/yaml";

// 只注册文章里常见的语言，避免把 Prism 全量语言包打进文章页 chunk
SyntaxHighlighter.registerLanguage("bash", bash);
SyntaxHighlighter.registerLanguage("c", c);
SyntaxHighlighter.registerLanguage("cpp", cpp);
SyntaxHighlighter.registerLanguage("csharp", csharp);
SyntaxHighlighter.registerLanguage("css", css);
SyntaxHighlighter.registerLanguage("diff", diff);
SyntaxHighlighter.registerLanguage("docker", docker);
SyntaxHighlighter.registerLanguage("go", go);
SyntaxHighlighter.registerLanguage("graphql", graphql);
SyntaxHighlighter.registerLanguage("java", java);
SyntaxHighlighter.registerLanguage("javascript", javascript);
SyntaxHighlighter.registerLanguage("json", json);
SyntaxHighlighter.registerLanguage("jsx", jsx);
SyntaxHighlighter.registerLanguage("kotlin", kotlin);
SyntaxHighlighter.registerLanguage("markdown", markdown);
SyntaxHighlighter.registerLanguage("php", php);
SyntaxHighlighter.registerLanguage("python", python);
SyntaxHighlighter.registerLanguage("ruby", ruby);
SyntaxHighlighter.registerLanguage("rust", rust);
SyntaxHighlighter.registerLanguage("scss", scss);
SyntaxHighlighter.registerLanguage("sql", sql);
SyntaxHighlighter.registerLanguage("swift", swift);
SyntaxHighlighter.registerLanguage("tsx", tsx);
SyntaxHighlighter.registerLanguage("typescript", typescript);
SyntaxHighlighter.registerLanguage("yaml", yaml);
import CommentNode from "@/components/commentTree/CommentNode";
import type { ArticleComment } from "@/types/Comment.ts";
import {
    Eye,
    Heart,
    MessageSquare,
    Clock,
    Calendar,
    FileText,
    Users,
    UserPlus,
    UserCheck,
    ThumbsUp,
    Send,
    Loader2,
    Bookmark,
    BookmarkCheck,
    Folder,
} from "lucide-react";
import styles from "./ArticleView.module.css";
import Avatar from "@/components/avatar/Avatar";
import AiSummary from "@/components/articleView/AiSummary";
import ErrorState from "@/components/errorState/ErrorState";
import FollowService from "@/services/FollowService.ts";
import PraiseService from "@/services/PraiseService.ts";
import CommentService from "@/services/CommentService.ts";
import { useAuth } from "@/contexts/AuthContext";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";
import message from "@/components/message/Message";
import { BookmarkService, type BookmarkFolder } from "@/services/BookmarkService";
import Modal from "@/components/modal/Modal";
import Button from "@/components/button/Button";

interface Heading {
    id: string;
    text: string;
    level: number;
}

export interface AuthorStats {
    followers: number;
    articles: number;
    likes: number;
}

interface ArticleViewProps {
    title: string;
    content: string;
    className?: string;
    author: string;
    authorAvatar?: string;
    authorId?: string | number;
    articleId?: string | number;
    authorStats?: AuthorStats;
    views: number;
    praises: number;
    update_time: string;
    pushlish_time: string;
    categories?: Array<{ id: number; name: string; color: string }>;
    labels?: Array<{ id: number; name: string; color: string }>;
    readingTime?: number;
}

const COMMENT_PAGE_SIZE = 20;

/** 按 id 去重后追加评论，避免分页请求重叠时出现重复项 */
const mergeComments = (base: ArticleComment[], incoming: ArticleComment[]): ArticleComment[] => {
    const seen = new Set(base.map((comment) => comment.id));
    const merged = [...base];
    incoming.forEach((comment) => {
        if (!seen.has(comment.id)) {
            seen.add(comment.id);
            merged.push(comment);
        }
    });
    return merged;
};

/** 收集评论树中已点赞的 id */
const collectLikedIds = (comments: ArticleComment[], likedIds: Set<number> = new Set<number>()): Set<number> => {
    comments.forEach((comment) => {
        if (comment.is_liked) {
            likedIds.add(comment.id);
        }
        if (comment.replies?.length) {
            collectLikedIds(comment.replies, likedIds);
        }
    });
    return likedIds;
};

// 使用 react-markdown 期望的标题属性类型
interface HeadingComponentProps extends React.HTMLAttributes<HTMLHeadingElement> {
    level?: number;
    node?: any;
}

const ArticleView: React.FC<ArticleViewProps> = ({
    title,
    author,
    authorAvatar,
    authorId,
    articleId,
    authorStats,
    views,
    praises,
    update_time,
    pushlish_time,
    content,
    className = "",
    categories = [],
    labels = [],
    readingTime,
}) => {
    const navigate = useNavigate();
    const { t } = useTranslation("article");
    const { user, isAuthenticated } = useAuth();
    const { settings } = useSiteSettings();
    const isOwnArticle = isAuthenticated && authorId != null && String(user?.id) === String(authorId);
    const [headings, setHeadings] = useState<Heading[]>([]);
    const [activeId, setActiveId] = useState<string>("");
    const [isContentReady, setIsContentReady] = useState(false);
    const contentRef = useRef<HTMLDivElement>(null);
    const programmaticScrollRef = useRef<{ id: string; top: number } | null>(null);

    // 互动状态
    const [isFollowing, setIsFollowing] = useState(false);
    const [followLoading, setFollowLoading] = useState(false);
    const [followersCount, setFollowersCount] = useState(authorStats?.followers ?? 0);
    const [isLiked, setIsLiked] = useState(false);
    const [likeLoading, setLikeLoading] = useState(false);
    const [isBookmarked, setIsBookmarked] = useState(false);
    const [bookmarkLoading, setBookmarkLoading] = useState(false);
    const [bookmarkPickerOpen, setBookmarkPickerOpen] = useState(false);
    const [bookmarkFolders, setBookmarkFolders] = useState<BookmarkFolder[]>([]);
    const [bookmarkFoldersLoading, setBookmarkFoldersLoading] = useState(false);
    const [bookmarkTarget, setBookmarkTarget] = useState(0);
    const [bookmarkSaving, setBookmarkSaving] = useState(false);
    const [isReadLater, setIsReadLater] = useState(false);
    const [readLaterLoading, setReadLaterLoading] = useState(false);
    const [likesCount, setLikesCount] = useState(praises);
    const [authorLikesCount, setAuthorLikesCount] = useState(authorStats?.likes ?? 0);
    const [commentsList, setCommentsList] = useState<ArticleComment[]>([]);
    const [commentsTotal, setCommentsTotal] = useState(0);
    const [commentsPage, setCommentsPage] = useState(1);
    const [commentsLoading, setCommentsLoading] = useState(false);
    const [commentsError, setCommentsError] = useState(false);
    const [commentsLoadingMore, setCommentsLoadingMore] = useState(false);
    const [commentsLoadMoreError, setCommentsLoadMoreError] = useState(false);
    const [commentText, setCommentText] = useState("");
    const [showCommentInput, setShowCommentInput] = useState(false);
    const [replyToId, setReplyToId] = useState<number | null>(null);
    const [replyText, setReplyText] = useState("");
    const [likedCommentIds, setLikedCommentIds] = useState<Set<number>>(new Set());
    const [editingId, setEditingId] = useState<number | null>(null);
    const [editText, setEditText] = useState("");
    const [mathPlugins, setMathPlugins] = useState<ArticleMarkdownPluginProps | null>(null);
    const hasMath = content.includes("$");
    const markdownPlugins = hasMath && mathPlugins ? mathPlugins : baseArticleMarkdownPlugins;

    // 文章包含公式时才加载 KaTeX，避免无公式文章也下载数学插件
    useEffect(() => {
        if (!hasMath || mathPlugins) {
            return;
        }
        let cancelled = false;
        void import("@/components/articleView/MathMarkdownPlugins")
            .then((module) => {
                if (!cancelled) {
                    setMathPlugins(module.articleMarkdownPlugins);
                }
            })
            .catch(() => {
                // 加载失败时按普通 Markdown 渲染
                if (!cancelled) {
                    setMathPlugins(baseArticleMarkdownPlugins);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [hasMath, mathPlugins]);

    // 页面加载时判断是否已关注作者、是否已点赞
    useEffect(() => {
        if (!isAuthenticated) {
            return;
        }
        if (authorId) {
            FollowService.isFollowing(authorId)
                .then(setIsFollowing)
                .catch((err: any) => {
                    console.error("检查关注状态失败:", err?.message || err);
                });
        }
        if (articleId) {
            PraiseService.isPraising(articleId)
                .then(setIsLiked)
                .catch((err: any) => {
                    console.error("检查点赞状态失败:", err?.message || err);
                });
        }
    }, [isAuthenticated, authorId, articleId]);

    // 评论数据获取（供首次加载、轮询与发表评论后刷新复用）
    const mountedRef = useRef(true);
    const commentRequestRef = useRef(0);
    const commentMoreRequestRef = useRef(0);
    const commentsLoadingMoreRef = useRef(false);
    const hasLoadedMoreRef = useRef(false);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            // 卸载后让所有进行中的评论请求失效，避免继续 setState
            mountedRef.current = false;
            commentRequestRef.current += 1;
            commentMoreRequestRef.current += 1;
            commentsLoadingMoreRef.current = false;
        };
    }, []);

    const loadComments = useCallback(
        async (options: { silent?: boolean } = {}) => {
            if (!articleId) {
                return;
            }
            const { silent = false } = options;
            const requestId = ++commentRequestRef.current;
            if (!silent) {
                setCommentsLoading(true);
                setCommentsError(false);
            }
            try {
                const data = await CommentService.getList({ article_id: articleId, page: 1, size: COMMENT_PAGE_SIZE });
                if (requestId !== commentRequestRef.current || !mountedRef.current) {
                    return;
                }
                setCommentsList(data.list);
                setCommentsTotal(data.total);
                setCommentsPage(1);
                setCommentsError(false);
                setCommentsLoadMoreError(false);
                setLikedCommentIds((prev) => {
                    const liked = collectLikedIds(data.list);
                    // 合并本地已有的点赞状态（用户操作过但服务端可能尚未反映的）
                    prev.forEach((id) => liked.add(id));
                    return liked;
                });
            } catch (err: unknown) {
                if (requestId !== commentRequestRef.current || !mountedRef.current) {
                    return;
                }
                // 轮询失败保持现状；初次加载/重试失败展示错误态
                if (!silent) {
                    setCommentsError(true);
                }
                console.error("加载评论失败:", err);
            } finally {
                if (requestId === commentRequestRef.current && mountedRef.current) {
                    setCommentsLoading(false);
                }
            }
        },
        [articleId],
    );

    // 切换文章时重置评论分页状态，再拉取第一页
    useEffect(() => {
        commentRequestRef.current += 1;
        commentMoreRequestRef.current += 1;
        commentsLoadingMoreRef.current = false;
        hasLoadedMoreRef.current = false;
        setCommentsList([]);
        setCommentsTotal(0);
        setCommentsError(false);
        setCommentsLoading(false);
        setCommentsLoadingMore(false);
        setCommentsLoadMoreError(false);
        if (articleId) {
            void loadComments();
        }
    }, [articleId, loadComments]);

    // 评论轮询：每 15 秒静默刷新一次；页面隐藏时暂停。
    // 已加载多页时暂停轮询，避免用第一页数据覆盖用户已加载的后续评论。
    useEffect(() => {
        if (!articleId) {
            return;
        }
        const timer = setInterval(() => {
            if (document.visibilityState === "visible" && !commentsLoadingMoreRef.current && !hasLoadedMoreRef.current) {
                void loadComments({ silent: true });
            }
        }, 15_000);
        return () => clearInterval(timer);
    }, [articleId, loadComments]);

    // 加载更多评论：按页码追加，并按 id 去重
    const handleLoadMoreComments = useCallback(async () => {
        if (!articleId || commentsLoadingMoreRef.current) {
            return;
        }
        commentsLoadingMoreRef.current = true;
        setCommentsLoadingMore(true);
        setCommentsLoadMoreError(false);
        const requestId = ++commentMoreRequestRef.current;
        const nextPage = commentsPage + 1;
        try {
            const data = await CommentService.getList({ article_id: articleId, page: nextPage, size: COMMENT_PAGE_SIZE });
            if (requestId !== commentMoreRequestRef.current || !mountedRef.current) {
                return;
            }
            hasLoadedMoreRef.current = true;
            setCommentsList((prev) => mergeComments(prev, data.list));
            setCommentsTotal(data.total);
            setCommentsPage(nextPage);
            setCommentsLoadMoreError(false);
            setLikedCommentIds((prev) => {
                const liked = collectLikedIds(data.list);
                prev.forEach((id) => liked.add(id));
                return liked;
            });
        } catch (err: unknown) {
            if (requestId !== commentMoreRequestRef.current || !mountedRef.current) {
                return;
            }
            // 保留已加载的评论，提示失败并允许重试
            setCommentsLoadMoreError(true);
            message.error(t("comment.loadFailed"));
            console.error("加载更多评论失败:", err);
        } finally {
            if (requestId === commentMoreRequestRef.current && mountedRef.current) {
                commentsLoadingMoreRef.current = false;
                setCommentsLoadingMore(false);
            }
        }
    }, [articleId, commentsList.length, t]);

    // 收藏 / 稍后读状态（后端暂无单文章状态接口，取列表首屏判断）
    useEffect(() => {
        if (!isAuthenticated || !articleId) {
            setIsBookmarked(false);
            setIsReadLater(false);
            return;
        }
        let cancelled = false;
        const load = async () => {
            try {
                const [bookmarks, readLater] = await Promise.all([
                    BookmarkService.getBookmarks(0, 1, 100),
                    BookmarkService.getReadLater(1, 100),
                ]);
                if (cancelled) {
                    return;
                }
                const id = String(articleId);
                setIsBookmarked(bookmarks.list.some((item) => item.id === id));
                setIsReadLater(readLater.list.some((item) => item.id === id));
            } catch {
                // 状态判断失败时保持默认未收藏
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, [isAuthenticated, articleId]);

    const openBookmarkPicker = async () => {
        setBookmarkTarget(0);
        setBookmarkPickerOpen(true);
        setBookmarkFoldersLoading(true);
        try {
            const folders = await BookmarkService.getFolders();
            setBookmarkFolders(folders);
        } catch {
            setBookmarkFolders([]);
        } finally {
            setBookmarkFoldersLoading(false);
        }
    };

    const confirmBookmark = async () => {
        if (!articleId || bookmarkSaving) {
            return;
        }
        setBookmarkSaving(true);
        try {
            await BookmarkService.addBookmark(articleId, bookmarkTarget > 0 ? bookmarkTarget : undefined);
            setIsBookmarked(true);
            const targetName =
                bookmarkTarget > 0
                    ? (bookmarkFolders.find((folder) => folder.id === bookmarkTarget)?.name ?? "")
                    : t("view.uncategorized");
            message.success(t("toast.bookmarkSuccessTo", { name: targetName }));
            setBookmarkPickerOpen(false);
        } catch (err: any) {
            message.error(err?.message || t("toast.actionFailed"));
        } finally {
            setBookmarkSaving(false);
        }
    };

    const handleBookmarkToggle = async () => {
        if (!isAuthenticated) {
            message.info(t("toast.signInFirst"));
            navigate("/auth?redirect=" + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        if (!articleId) {
            return;
        }
        if (!isBookmarked) {
            await openBookmarkPicker();
            return;
        }
        setBookmarkLoading(true);
        try {
            await BookmarkService.removeBookmark(articleId);
            setIsBookmarked(false);
            message.success(t("toast.bookmarkRemoved"));
        } catch (err: any) {
            message.error(err?.message || t("toast.actionFailed"));
        } finally {
            setBookmarkLoading(false);
        }
    };

    const handleReadLaterToggle = async () => {
        if (!isAuthenticated) {
            message.info(t("toast.signInFirst"));
            navigate("/auth?redirect=" + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        if (!articleId) {
            return;
        }
        setReadLaterLoading(true);
        try {
            if (isReadLater) {
                await BookmarkService.removeReadLater(articleId);
                setIsReadLater(false);
                message.success(t("toast.readLaterRemoved"));
            } else {
                await BookmarkService.addReadLater(articleId);
                setIsReadLater(true);
                message.success(t("toast.readLaterSuccess"));
            }
        } catch (err: any) {
            message.error(err?.message || t("toast.actionFailed"));
        } finally {
            setReadLaterLoading(false);
        }
    };

    const handleFollowToggle = async () => {
        if (!isAuthenticated) {
            message.info(t("toast.signInFirst"));
            navigate("/auth?redirect=" + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        if (!authorId) {
            return;
        }
        setFollowLoading(true);
        try {
            if (isFollowing) {
                await FollowService.unfollow(authorId);
                setIsFollowing(false);
                setFollowersCount((c) => Math.max(0, c - 1));
                message.success(t("toast.unfollowSuccess"));
            } else {
                await FollowService.follow(authorId);
                setIsFollowing(true);
                setFollowersCount((c) => c + 1);
                message.success(t("toast.followSuccess"));
            }
        } catch (err: any) {
            message.error(err?.response?.data?.msg || err?.message || t("toast.actionFailed"));
        } finally {
            setFollowLoading(false);
        }
    };

    const handleLikeToggle = async () => {
        if (!isAuthenticated) {
            message.info(t("toast.signInFirst"));
            navigate("/auth?redirect=" + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        if (!articleId) {
            return;
        }
        setLikeLoading(true);
        try {
            const res = await PraiseService.toggle(articleId);
            setIsLiked(res.is_praising);
            setLikesCount(res.praise_count);
            setAuthorLikesCount((c) => (res.is_praising ? c + 1 : Math.max(0, c - 1)));
        } catch (err: any) {
            message.error(err?.response?.data?.msg || err?.message || t("toast.actionFailed"));
        } finally {
            setLikeLoading(false);
        }
    };

    const handleCommentSubmit = async () => {
        const trimmed = commentText.trim();
        if (!trimmed || !articleId) {
            return;
        }
        if (!isAuthenticated) {
            message.info(t("toast.signInFirst"));
            navigate("/auth?redirect=" + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        try {
            const newComment = await CommentService.create({
                article_id: articleId,
                content: trimmed,
            });
            setCommentsList((prev) => [
                {
                    id: newComment.id,
                    user: newComment.user,
                    avatar: newComment.avatar,
                    user_id: newComment.user_id,
                    content: newComment.content,
                    time: newComment.time,
                    likes: newComment.likes,
                    replies: [],
                    is_liked: newComment.is_liked,
                    reply_count: newComment.reply_count,
                },
                ...prev,
            ]);
            setCommentText("");
            message.success(t("toast.commentSuccess"));
            // 重新拉第一页并重置列表/总数，确保新评论与评论总数及时同步
            hasLoadedMoreRef.current = false;
            void loadComments({ silent: true });
        } catch (err: any) {
            message.error(err?.response?.data?.msg || err?.msg || err?.message || t("toast.commentFailed"));
        }
    };

    const handleReplySubmit = async (parentId: number) => {
        const trimmed = replyText.trim();
        if (!trimmed || !articleId) {
            return;
        }
        if (!isAuthenticated) {
            message.info(t("toast.signInFirst"));
            navigate("/auth?redirect=" + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        try {
            const newReply = await CommentService.create({
                article_id: articleId,
                content: trimmed,
                parent_id: parentId,
            });
            setCommentsList((prev) =>
                addReplyToTree(prev, parentId, {
                    id: newReply.id,
                    user: newReply.user,
                    avatar: newReply.avatar,
                    user_id: newReply.user_id,
                    content: newReply.content,
                    time: newReply.time,
                    likes: newReply.likes,
                    replies: [],
                    is_liked: newReply.is_liked,
                    reply_count: 0,
                }),
            );
            setReplyText("");
            setReplyToId(null);
            message.success(t("toast.replySuccess"));
        } catch (err: any) {
            message.error(err?.response?.data?.msg || err?.msg || err?.message || t("toast.replyFailed"));
        }
    };

    const handleCommentLike = async (commentId: number) => {
        if (!isAuthenticated) {
            message.info(t("toast.signInFirst"));
            navigate("/auth?redirect=" + encodeURIComponent(window.location.pathname + window.location.search));
            return;
        }
        try {
            const res = await CommentService.togglePraise(commentId);
            const delta = res.is_praising ? 1 : -1;
            setLikedCommentIds((prev) => {
                const next = new Set(prev);
                if (res.is_praising) {
                    next.add(commentId);
                } else {
                    next.delete(commentId);
                }
                return next;
            });
            setCommentsList((prev) => prev.map((c) => toggleCommentLike(c, commentId, delta)));
        } catch (err: any) {
            message.error(err?.response?.data?.msg || err?.msg || err?.message || t("toast.actionFailed"));
        }
    };

    // 递归查找并更新评论/回复的点赞数
    const toggleCommentLike = (comment: ArticleComment, targetId: number, delta: number): ArticleComment => {
        if (comment.id === targetId) {
            return { ...comment, likes: comment.likes + delta };
        }
        if (comment.replies?.length) {
            return {
                ...comment,
                replies: comment.replies.map((r) => toggleCommentLike(r, targetId, delta)),
            };
        }
        return comment;
    };

    // 递归更新评论/回复的内容
    const updateComment = (comment: ArticleComment, targetId: number, newContent: string): ArticleComment => {
        if (comment.id === targetId) {
            return { ...comment, content: newContent };
        }
        if (comment.replies?.length) {
            return {
                ...comment,
                replies: comment.replies.map((r) => updateComment(r, targetId, newContent)),
            };
        }
        return comment;
    };

    // 递归向评论树中添加回复
    const addReplyToTree = (comments: ArticleComment[], parentId: number, newReply: ArticleComment): ArticleComment[] => {
        return comments.map((c) => {
            if (c.id === parentId) {
                const replies = Array.isArray(c.replies) ? c.replies : [];
                return { ...c, replies: [...replies, newReply] };
            }
            if (c.replies?.length) {
                return { ...c, replies: addReplyToTree(c.replies, parentId, newReply) };
            }
            return c;
        });
    };

    const handleStartEdit = (comment: ArticleComment) => {
        setEditingId(comment.id);
        setEditText(comment.content);
    };

    const handleCancelEdit = () => {
        setEditingId(null);
        setEditText("");
    };

    const handleSaveEdit = async (commentId: number) => {
        const trimmed = editText.trim();
        if (!trimmed || trimmed === commentsList.find((c) => c.id === commentId)?.content) {
            return;
        }
        try {
            await CommentService.update({ id: commentId, content: trimmed });
            setCommentsList((prev) => prev.map((c) => updateComment(c, commentId, trimmed)));
            setEditingId(null);
            setEditText("");
            message.success(t("toast.commentUpdated"));
        } catch (err: any) {
            message.error(err?.response?.data?.msg || err?.msg || err?.message || t("toast.editFailed"));
        }
    };

    // 生成更安全的 ID
    const generateId = (text: string): string => {
        return text
            .toLowerCase()
            .replace(/[^a-z0-9\u4e00-\u9fa5\s-]/g, "")
            .replace(/\s+/g, "-")
            .replace(/-+/g, "-")
            .replace(/^-|-$/g, "");
    };

    // 提取标题
    useEffect(() => {
        const extractHeadings = (markdown: string): Heading[] => {
            const extracted: Heading[] = [];
            let fence: { marker: string; length: number } | null = null;

            markdown.split(/\r?\n/).forEach((line) => {
                const fenceMatch = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
                if (fenceMatch) {
                    const marker = fenceMatch[1][0];
                    const markerLength = fenceMatch[1].length;

                    if (!fence) {
                        fence = { marker, length: markerLength };
                        return;
                    }

                    if (marker === fence.marker && markerLength >= fence.length && fenceMatch[2].trim() === "") {
                        fence = null;
                    }
                    return;
                }

                if (fence) {
                    return;
                }

                const headingMatch = line.match(/^ {0,3}(#{1,6})\s+(.+)$/);
                if (!headingMatch) {
                    return;
                }

                const level = headingMatch[1].length;
                const text = headingMatch[2].trim().replace(/\s+#+\s*$/, "");
                extracted.push({ id: generateId(text), text, level });
            });

            return extracted;
        };

        const extractedHeadings = extractHeadings(content);
        setHeadings(extractedHeadings);
    }, [content]);

    // 有公式时等待 KaTeX 插件加载完成再展示正文，避免公式先以原始文本闪现
    useEffect(() => {
        if (hasMath && !mathPlugins) {
            return;
        }
        const timer = setTimeout(() => {
            setIsContentReady(true);
        }, 100);
        return () => clearTimeout(timer);
    }, [content, hasMath, mathPlugins]);

    // 根据实际滚动容器的位置更新目录，并处理首尾标题无法越过激活线的边界情况。
    useEffect(() => {
        if (!contentRef.current || headings.length === 0) {
            return;
        }

        const scrollContainer = contentRef.current.closest<HTMLElement>(".simplebar-content-wrapper");
        const scrollTarget: HTMLElement | Window = scrollContainer ?? window;
        let frameId = 0;

        const updateActiveHeading = () => {
            const scrollTop = scrollContainer?.scrollTop ?? window.scrollY;
            const scrollHeight = scrollContainer?.scrollHeight ?? document.documentElement.scrollHeight;
            const clientHeight = scrollContainer?.clientHeight ?? window.innerHeight;
            const programmaticScroll = programmaticScrollRef.current;

            if (programmaticScroll) {
                setActiveId(programmaticScroll.id);
                if (Math.abs(scrollTop - programmaticScroll.top) <= 2) {
                    programmaticScrollRef.current = null;
                }
                return;
            }

            if (scrollTop <= 8) {
                setActiveId(headings[0].id);
                if (window.location.hash) {
                    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
                }
                return;
            }

            if (scrollTop + clientHeight >= scrollHeight - 8) {
                setActiveId(headings[headings.length - 1].id);
                return;
            }

            const containerTop = scrollContainer?.getBoundingClientRect().top ?? 0;
            const activationLine = containerTop + 100;
            let currentId = "";

            for (const heading of headings) {
                const element = document.getElementById(heading.id);
                if (element && element.getBoundingClientRect().top <= activationLine) {
                    currentId = heading.id;
                } else if (element) {
                    break;
                }
            }

            setActiveId(currentId);
        };

        const handleScroll = () => {
            window.cancelAnimationFrame(frameId);
            frameId = window.requestAnimationFrame(updateActiveHeading);
        };

        const handleBackToTop = () => {
            programmaticScrollRef.current = { id: headings[0].id, top: 0 };
            setActiveId(headings[0].id);
        };

        scrollTarget.addEventListener("scroll", handleScroll, { passive: true });
        window.addEventListener("app:scroll-to-top", handleBackToTop);
        updateActiveHeading();

        return () => {
            scrollTarget.removeEventListener("scroll", handleScroll);
            window.removeEventListener("app:scroll-to-top", handleBackToTop);
            window.cancelAnimationFrame(frameId);
        };
    }, [headings]);

    // 修复目录点击跳转
    const handleTocClick = useCallback((id: string, event: React.MouseEvent) => {
        event.preventDefault();

        const element = document.getElementById(id);
        if (element) {
            const scrollContainer = element.closest(".simplebar-content-wrapper");
            const top = scrollContainer
                ? element.getBoundingClientRect().top - scrollContainer.getBoundingClientRect().top + scrollContainer.scrollTop - 76
                : element.getBoundingClientRect().top + window.scrollY - 76;
            const maxScrollTop = scrollContainer
                ? scrollContainer.scrollHeight - scrollContainer.clientHeight
                : document.documentElement.scrollHeight - window.innerHeight;
            const targetTop = Math.max(0, Math.min(top, maxScrollTop));

            programmaticScrollRef.current = { id, top: targetTop };
            setActiveId(id);

            (scrollContainer ?? window).scrollTo({
                top: targetTop,
                behavior: "smooth",
            });

            // 更新URL的hash（可选）
            window.history.pushState(null, "", `#${id}`);
        }
    }, []);

    // 复制代码功能
    const handleCopyCode = useCallback(
        (code: string) => {
            if (navigator.clipboard?.writeText) {
                navigator.clipboard
                    .writeText(code)
                    .then(() => {
                        message.success(t("code.copied"));
                    })
                    .catch(() => {
                        message.error(t("code.copyFailed"));
                    });
            } else {
                // 降级方案：非 HTTPS / 旧浏览器
                const textarea = document.createElement("textarea");
                textarea.value = code;
                textarea.style.position = "fixed";
                textarea.style.opacity = "0";
                document.body.appendChild(textarea);
                textarea.select();
                try {
                    document.execCommand("copy");
                    message.success(t("code.copied"));
                } catch {
                    message.error(t("code.copyFailed"));
                }
                document.body.removeChild(textarea);
            }
        },
        [t],
    );

    // 创建标题组件
    const createHeadingComponent = (level: number) => {
        return ({ children, ...props }: HeadingComponentProps) => {
            const text = React.Children.toArray(children).join("");
            const id = generateId(text);

            switch (level) {
                case 1:
                    return (
                        <h1 id={id} {...props}>
                            {children}
                        </h1>
                    );
                case 2:
                    return (
                        <h2 id={id} {...props}>
                            {children}
                        </h2>
                    );
                case 3:
                    return (
                        <h3 id={id} {...props}>
                            {children}
                        </h3>
                    );
                case 4:
                    return (
                        <h4 id={id} {...props}>
                            {children}
                        </h4>
                    );
                case 5:
                    return (
                        <h5 id={id} {...props}>
                            {children}
                        </h5>
                    );
                case 6:
                    return (
                        <h6 id={id} {...props}>
                            {children}
                        </h6>
                    );
                default:
                    return (
                        <h2 id={id} {...props}>
                            {children}
                        </h2>
                    );
            }
        };
    };

    // 简化段落组件 - 不要干预代码块处理
    const ParagraphComponent: React.FC<React.HTMLAttributes<HTMLParagraphElement> & { node?: any }> = ({ children, ...props }) => {
        return <p {...props}>{children}</p>;
    };

    const getTocItemClass = (level: number, id: string) => {
        const baseClass = styles.tocItem;
        const levelClass = level === 1 ? styles.tocItemH1 : level === 2 ? styles.tocItemH2 : styles.tocItemH3;
        const activeClass = id === activeId ? styles.active : "";

        return `${baseClass} ${levelClass} ${activeClass}`.trim();
    };

    return (
        <div className={`${styles.container} ${className} ${!isContentReady ? styles.loading : styles.ready}`} ref={contentRef}>
            <aside className={styles.sidebar}>
                {/* 作者卡片 */}
                <div className={styles.authorCard}>
                    <div className={styles.authorCardTop}>
                        <div className={styles.authorCardAvatar} onClick={() => authorId && navigate(`/profile/${authorId}`)}>
                            <Avatar src={authorAvatar} name={author} size={64} className={styles.authorCardAvatarImg} />
                        </div>
                        <div className={styles.authorCardInfo}>
                            <span className={styles.authorCardName} onClick={() => authorId && navigate(`/profile/${authorId}`)}>
                                {author}
                            </span>
                            <span className={styles.authorCardMeta}>{t("view.publishedAt", { time: pushlish_time })}</span>
                            {authorStats && (
                                <div className={styles.authorCardStats}>
                                    <span className={styles.authorStatItem}>
                                        <FileText size={12} />
                                        {authorStats.articles}
                                    </span>
                                    <span className={styles.authorStatItem}>
                                        <Users size={12} />
                                        {followersCount}
                                    </span>
                                    <span className={styles.authorStatItem}>
                                        <Heart size={12} />
                                        {authorLikesCount}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>
                    <div className={styles.authorCardActions}>
                        {!isOwnArticle && (
                            <button
                                className={`${styles.followButton} ${isFollowing ? styles.following : ""}`}
                                onClick={handleFollowToggle}
                                disabled={followLoading}
                            >
                                {followLoading ? (
                                    <Loader2 size={14} className={styles.loadingSpin} />
                                ) : isFollowing ? (
                                    <>
                                        <UserCheck size={14} />
                                        {t("view.following")}
                                    </>
                                ) : (
                                    <>
                                        <UserPlus size={14} />
                                        {t("view.follow")}
                                    </>
                                )}
                            </button>
                        )}
                        <button
                            className={`${styles.followButton} ${isLiked ? styles.following : ""}`}
                            onClick={handleLikeToggle}
                            disabled={likeLoading}
                        >
                            {likeLoading ? (
                                <Loader2 size={14} className={styles.loadingSpin} />
                            ) : (
                                <>
                                    <ThumbsUp size={14} className={isLiked ? styles.likeIconActive : ""} />
                                    {isLiked ? t("view.liked") : t("view.like")}
                                </>
                            )}
                        </button>
                    </div>
                </div>

                {(categories.length > 0 || labels.length > 0) && (
                    <div className={styles.tagCard}>
                        <div className={styles.tagCardTitle}>{t("view.categoryAndTags")}</div>
                        <div className={styles.tagCardContent}>
                            {categories.map((cat) => (
                                <span key={`cat-${cat.id}`} className={styles.categoryBadge}>
                                    {cat.name}
                                </span>
                            ))}
                            {labels.map((label) => (
                                <span key={`label-${label.id}`} className={styles.labelTag}>
                                    {label.name}
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                {headings.length > 0 && (
                    <nav className={styles.toc}>
                        <div className={styles.tocTitle}>{t("view.toc")}</div>
                        <div className={styles.tocList}>
                            {headings.map((heading) => (
                                <a
                                    key={heading.id}
                                    href={`#${heading.id}`}
                                    className={getTocItemClass(heading.level, heading.id)}
                                    onClick={(e) => handleTocClick(heading.id, e)}
                                >
                                    {heading.text}
                                </a>
                            ))}
                        </div>
                    </nav>
                )}
            </aside>
            <div className={styles.content}>
                <article className={styles.article}>
                    {/* 文章头部 */}
                    <header className={styles.articleHeader}>
                        <h1 className={styles.title}>{title}</h1>

                        <div className={styles.metaRow}>
                            <span className={styles.metaItem}>
                                <Calendar size={13} />
                                {t("view.publishedAt", { time: pushlish_time })}
                            </span>
                            {update_time !== pushlish_time && (
                                <span className={styles.metaItem}>{t("view.updatedAt", { time: update_time })}</span>
                            )}
                            <span className={styles.metaItem}>
                                <Eye size={14} />
                                {t("view.views", { value: views })}
                            </span>
                            <span className={styles.metaItem}>
                                <Heart size={14} />
                                {t("view.likes", { value: likesCount })}
                            </span>
                            <span className={styles.metaItem}>
                                <MessageSquare size={14} />
                                {t("view.comments", { value: commentsTotal })}
                            </span>
                            {readingTime && (
                                <span className={styles.metaItem}>
                                    <Clock size={14} />
                                    {t("view.readingTime", { value: readingTime })}
                                </span>
                            )}
                        </div>
                    </header>

                    <AiSummary articleId={articleId} />

                    <div className={`${styles.markdownBody} ${!isContentReady ? styles.contentLoading : styles.contentReady}`}>
                        {!isContentReady && (
                            <div className={styles.loadingIndicator}>
                                <div className={styles.spinner}></div>
                                <span>{t("view.rendering")}</span>
                            </div>
                        )}
                        <ReactMarkdown
                            {...markdownPlugins}
                            components={articleMarkdownComponents({
                                styles,
                                paragraph: ParagraphComponent,
                                heading: createHeadingComponent,
                                onCopy: handleCopyCode,
                                trimCode: true,
                                unwrapPre: true,
                                renderCode: (code, language) => (
                                    <SyntaxHighlighter
                                        style={vscDarkPlus}
                                        language={language}
                                        PreTag="div"
                                        showLineNumbers
                                        customStyle={{ margin: 0, borderRadius: "0 0 8px 8px", fontSize: "14px" }}
                                    >
                                        {code}
                                    </SyntaxHighlighter>
                                ),
                            })}
                            skipHtml={false}
                            unwrapDisallowed={false}
                        >
                            {content}
                        </ReactMarkdown>
                    </div>
                </article>

                {/* 文章尾部操作 */}
                <div className={styles.articleFooterActions}>
                    <button
                        className={`${styles.articleAction} ${isBookmarked ? styles.articleActionActive : ""}`}
                        onClick={() => void handleBookmarkToggle()}
                        disabled={bookmarkLoading}
                    >
                        {bookmarkLoading ? (
                            <Loader2 size={15} className={styles.loadingSpin} />
                        ) : isBookmarked ? (
                            <BookmarkCheck size={15} />
                        ) : (
                            <Bookmark size={15} />
                        )}
                        {isBookmarked ? t("view.bookmarked") : t("view.bookmark")}
                    </button>
                    <button
                        className={`${styles.articleAction} ${isReadLater ? styles.articleActionActive : ""}`}
                        onClick={() => void handleReadLaterToggle()}
                        disabled={readLaterLoading}
                    >
                        {readLaterLoading ? <Loader2 size={15} className={styles.loadingSpin} /> : <Clock size={15} />}
                        {isReadLater ? t("view.readLaterAdded") : t("view.readLater")}
                    </button>
                </div>

                {/* 评论区域 */}
                {settings.allowComments ? (
                    <div className={styles.commentSection}>
                        <div className={styles.commentHeader}>
                            <h3 className={styles.commentTitle}>
                                <MessageSquare size={18} />
                                {t("comment.title", { value: commentsTotal })}
                            </h3>
                            <button className={styles.writeCommentButton} onClick={() => setShowCommentInput(!showCommentInput)}>
                                {showCommentInput ? t("comment.collapse") : t("comment.write")}
                            </button>
                        </div>

                        {/* 评论输入框 */}
                        {showCommentInput && (
                            <div className={styles.commentInputWrapper}>
                                <textarea
                                    className={styles.commentTextarea}
                                    placeholder={t("comment.placeholder")}
                                    value={commentText}
                                    onChange={(e) => setCommentText(e.target.value)}
                                    rows={3}
                                />
                                <div className={styles.commentInputFooter}>
                                    <span className={styles.commentHint}>
                                        {t("comment.markdownHint")}
                                        {settings.moderateComments && t("comment.moderateHint")}
                                    </span>
                                    <button
                                        className={styles.commentSubmitButton}
                                        onClick={handleCommentSubmit}
                                        disabled={!commentText.trim()}
                                    >
                                        <Send size={14} />
                                        {t("comment.submit")}
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* 评论列表 */}
                        <div className={styles.commentList}>
                            {commentsError ? (
                                <ErrorState
                                    title={t("comment.loadFailed")}
                                    actionText={t("comment.retry")}
                                    onAction={() => {
                                        void loadComments();
                                    }}
                                    className={styles.commentError}
                                />
                            ) : commentsLoading ? (
                                <div className={styles.commentEmpty}>{t("comment.loading")}</div>
                            ) : commentsList.length === 0 ? (
                                <div className={styles.commentEmpty}>{t("comment.empty")}</div>
                            ) : (
                                <>
                                    {commentsList.map((comment) => (
                                        <CommentNode
                                            key={comment.id}
                                            comment={comment}
                                            depth={0}
                                            likedCommentIds={likedCommentIds}
                                            editingId={editingId}
                                            editText={editText}
                                            replyToId={replyToId}
                                            replyText={replyText}
                                            currentUserId={user?.id != null ? Number(user.id) : undefined}
                                            isAuthenticated={isAuthenticated}
                                            onLike={handleCommentLike}
                                            onToggleReply={(id) => setReplyToId(replyToId === id ? null : id)}
                                            onStartEdit={handleStartEdit}
                                            onSaveEdit={handleSaveEdit}
                                            onCancelEdit={handleCancelEdit}
                                            onReplyTextChange={setReplyText}
                                            onReplySubmit={handleReplySubmit}
                                            onReplyCancel={() => {
                                                setReplyToId(null);
                                                setReplyText("");
                                            }}
                                            onEditTextChange={setEditText}
                                        />
                                    ))}
                                    {commentsList.length < commentsTotal && (
                                        <div className={styles.commentLoadMore}>
                                            {commentsLoadMoreError && (
                                                <span className={styles.commentLoadMoreError}>{t("comment.loadFailed")}</span>
                                            )}
                                            <button
                                                type="button"
                                                className={styles.commentLoadMoreButton}
                                                onClick={() => {
                                                    void handleLoadMoreComments();
                                                }}
                                                disabled={commentsLoadingMore}
                                            >
                                                {commentsLoadingMore ? (
                                                    <>
                                                        <Loader2 size={14} className={styles.loadingSpin} />
                                                        {t("comment.loading")}
                                                    </>
                                                ) : commentsLoadMoreError ? (
                                                    t("comment.retry")
                                                ) : (
                                                    t("comment.loadMore")
                                                )}
                                            </button>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className={styles.commentSection}>
                        <div className={styles.commentEmpty}>{t("comment.closed")}</div>
                    </div>
                )}
            </div>

            <Modal
                visible={bookmarkPickerOpen}
                title={t("view.bookmarkPickerTitle")}
                onClose={() => {
                    if (!bookmarkSaving) {
                        setBookmarkPickerOpen(false);
                    }
                }}
                footer={
                    <>
                        <Button
                            type="button"
                            color="secondary"
                            variant="ghost"
                            onClick={() => setBookmarkPickerOpen(false)}
                            disabled={bookmarkSaving}
                        >
                            {t("view.cancel")}
                        </Button>
                        <Button
                            type="button"
                            color="primary"
                            onClick={() => void confirmBookmark()}
                            loading={bookmarkSaving}
                            disabled={bookmarkFoldersLoading}
                        >
                            {t("view.bookmarkConfirm")}
                        </Button>
                    </>
                }
            >
                <div className={styles.bookmarkPicker}>
                    <p className={styles.bookmarkPickerHint}>{t("view.bookmarkPickerHint")}</p>
                    {bookmarkFoldersLoading ? (
                        <div className={styles.bookmarkPickerEmpty}>{t("view.bookmarkFoldersLoading")}</div>
                    ) : (
                        <div className={styles.bookmarkFolderList} role="radiogroup">
                            <button
                                type="button"
                                role="radio"
                                aria-checked={bookmarkTarget === 0}
                                className={`${styles.bookmarkFolder} ${bookmarkTarget === 0 ? styles.bookmarkFolderActive : ""}`}
                                onClick={() => setBookmarkTarget(0)}
                            >
                                <Folder size={14} />
                                <span className={styles.bookmarkFolderName}>{t("view.uncategorized")}</span>
                            </button>
                            {bookmarkFolders
                                .filter((folder) => folder.id > 0)
                                .map((folder) => (
                                    <button
                                        key={folder.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={bookmarkTarget === folder.id}
                                        className={`${styles.bookmarkFolder} ${bookmarkTarget === folder.id ? styles.bookmarkFolderActive : ""}`}
                                        onClick={() => setBookmarkTarget(folder.id)}
                                    >
                                        <Folder size={14} />
                                        <span className={styles.bookmarkFolderName}>{folder.name}</span>
                                        <span className={styles.bookmarkFolderCount}>{folder.articleCount}</span>
                                    </button>
                                ))}
                        </div>
                    )}
                </div>
            </Modal>
        </div>
    );
};

export default ArticleView;
